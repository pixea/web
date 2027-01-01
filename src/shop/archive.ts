import { Zip, ZipPassThrough } from "fflate";
import type { Line } from "@/shop/model";

type Entry = { name: string } & (
  | { data: Uint8Array }
  | { key: string; size: number }
);

export function photoFilename(name: string) {
  const clean = [...name.replace(/[^\p{L}\p{N}._ -]/gu, "_")].slice(-60).join("");
  return /\.(?:png|jpe?g|gif|tiff?|psd|pdf|svg|eps|cdr|heic|heif|avif|webp|bmp)$/i.test(clean)
    ? clean
    : clean + ".bin";
}

export function printFile(line: Line, index: number, photo: number) {
  const { files } = line.item;
  const file = files.items[photo];
  const copies = line.perPhoto
    ? (file.pieces ?? files.pieces ?? 1)
    : line.quantity;
  const prefix = line.perPhoto
    ? `${index + 1}/${photo + 1}-${copies}x-`
    : `${index + 1}-${copies}x/${photo + 1}-`;
  let filename = photoFilename(file.name);
  if (new TextEncoder().encode(prefix + filename).length > 255) {
    filename = [...filename]
      .slice(-Math.floor((255 - prefix.length) / 4))
      .join("");
  }
  return { name: prefix + filename, copies };
}

/** Exact length for ZipPassThrough with a data descriptor and no extras. */
export function archiveLength(entries: Entry[]) {
  if (entries.length >= 65535) return;
  const encoder = new TextEncoder();
  let bytes = 22; // End of central directory
  for (const entry of entries) {
    const size = "data" in entry ? entry.data.byteLength : entry.size;
    if (!Number.isSafeInteger(size) || size < 0) return;
    const nameBytes = encoder.encode(entry.name).length;
    if (nameBytes > 0xffff) return;
    // Local header, data descriptor and central directory record.
    bytes += 30 + 16 + 46 + 2 * nameBytes + size;
    if (bytes >= 0xffffffff) return;
  }
  return bytes;
}

export function fitsZip(entries: Entry[]) {
  return archiveLength(entries) !== undefined;
}

export function streamArchive(
  entries: Entry[],
  open: (key: string) => Promise<ReadableStream<Uint8Array> | undefined>
) {
  let index = 0;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let file: ZipPassThrough;
  let zip: Zip;
  let remaining = 0;
  let cancelled = false;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((error, chunk, done) => {
        if (error) throw error;
        if (chunk.length) controller.enqueue(chunk);
        if (done) controller.close();
      });
    },
    async pull() {
      if (!reader) {
        const entry = entries[index++];
        if (!entry) {
          zip.end();
          return;
        }
        file = new ZipPassThrough(entry.name);
        zip.add(file);
        if ("data" in entry) {
          file.push(entry.data, true);
          return;
        }
        remaining = entry.size;
        const body = await open(entry.key);
        if (!body) throw new Error("Missing original");
        if (cancelled) return body.cancel();
        reader = body.getReader();
      }
      const { value, done } = await reader.read();
      if (cancelled) return;
      if (done) {
        reader = undefined;
        if (remaining !== 0) throw new Error("Incomplete original");
        file.push(new Uint8Array(), true);
      } else {
        remaining -= value.length;
        if (remaining < 0) {
          await reader.cancel();
          throw new Error("Unexpected original size");
        }
        file.push(value);
      }
    },
    cancel() {
      cancelled = true;
      zip.terminate();
      return reader?.cancel();
    },
  });
}
