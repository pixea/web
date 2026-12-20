import { Zip, ZipPassThrough } from "fflate";
import { getPhotos } from "@/utils/s3";
import type { Photo } from "@/db/validation";
export function photoArchive(lines: Photo[][], filename: string) {
  const bucket = getPhotos();
  const body = new TransformStream<Uint8Array, Uint8Array>();
  const writer = body.writable.getWriter();
  async function archive() {
    const zip = new Zip((error, chunk) => {
      if (error) throw error;
      void writer.write(chunk).catch(() => {});
    });
    for (const [i, line] of lines.entries()) {
      for (const [j, photo] of line.entries()) {
        const file = await bucket.get("original/" + photo.s3Key);
        if (!file) throw new Error("Missing original");
        const entry = new ZipPassThrough(
          i + 1 + "/" + (j + 1) + "-" + photo.name.replace(/[^\w.-]/g, "_"),
        );
        zip.add(entry);
        const reader = file.body.getReader();
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          entry.push(chunk.value);
          await writer.ready;
        }
        entry.push(new Uint8Array(), true);
      }
    }
    zip.end();
    await writer.close();
  }
  void archive().catch((e) => writer.abort(e));
  return new Response(body.readable, {
    headers: {
      "Content-Type": "application/zip",
      "Cache-Control": "private, no-store",
      "Content-Disposition": "attachment; filename=" + filename + ".zip",
    },
  });
}
