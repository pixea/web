import { test } from "node:test";
import assert from "node:assert/strict";
import { partLimits } from "../src/studios/delivery.ts";
import {
  archiveLength,
  fitsZip,
  photoFilename,
  printFile,
  streamArchive,
} from "../src/shop/archive.ts";

const entries = [
  { name: "1/a.jpg", key: "one", size: 6 },
  { name: "2/b.jpg", key: "two", size: 6 },
];

if (process.env.GALLERY_FULL_SIZE === "1") {
  // Measure the ZIP writer separately from Miniflare's local storage and
  // the recipient's PNG verifier. Only a source chunk and the ZIP are live.
  test("one maximum gallery ZIP part with a streaming source and sink", async (t) => {
    const files = Array.from({ length: partLimits.files }, (_, i) => ({
      name: String(i + 1).padStart(3, "0") + "-print.png",
      key: String(i),
      size: partLimits.bytes / partLimits.files,
    }));
    const start = process.memoryUsage.rss();
    let peak = start;
    const cpu = process.cpuUsage();
    let opens = 0;
    const zip = streamArchive(files, async (key) => {
      assert.equal(key, String(opens++));
      let left = files[Number(key)].size;
      return new ReadableStream({
        pull(controller) {
          const length = Math.min(left, 65536);
          controller.enqueue(new Uint8Array(length).fill(Number(key)));
          left -= length;
          if (!left) controller.close();
        },
      });
    });
    let bytes = 0;
    for await (const chunk of zip) {
      bytes += chunk.byteLength;
      peak = Math.max(peak, process.memoryUsage.rss());
    }
    const used = process.cpuUsage(cpu);
    assert.equal(bytes, archiveLength(files));
    assert.equal(opens, files.length);
    t.diagnostic(
      JSON.stringify({
        bytes,
        opens,
        cpuMs: (used.user + used.system) / 1000,
        start,
        peak,
      }),
    );
  });
}

test("the advertised length matches streamed Unicode paths and the staff job sheet", async () => {
  const files = [
    { name: "Pixea.txt", data: new TextEncoder().encode("Zábery č. 1 a 2") },
    ...entries.map((entry, i) => ({
      ...entry,
      name: i + 1 + "/1-2x-Štrbské pleso.jpg",
    })),
  ];
  const body = streamArchive(files, async () => new Response("abcdef").body);
  const bytes = await new Response(body).arrayBuffer();
  assert.equal(archiveLength(files), bytes.byteLength);
  for (const size of [-1, NaN, 1.5, Number.MAX_SAFE_INTEGER]) {
    assert.equal(archiveLength([{ ...entries[0], size }]), undefined);
  }
});

test("a cancelled pending R2 read is released without opening another file", async () => {
  const opened = Promise.withResolvers();
  const body = Promise.withResolvers();
  const cancelled = Promise.withResolvers();
  const keys = [];
  const archive = streamArchive(entries, async (key) => {
    keys.push(key);
    opened.resolve();
    return body.promise;
  });
  const reader = archive.getReader();
  await opened.promise;
  await reader.cancel();
  body.resolve(new ReadableStream({ cancel: () => cancelled.resolve() }));
  await cancelled.promise;
  assert.deepEqual(keys, ["one"]);
});

test("cancelled downloads stop reading R2 before the next original", async () => {
  const started = [];
  let cancelled = false;
  const stream = streamArchive(entries, async (key) => {
    started.push(key);
    return new ReadableStream({
      pull(controller) {
        controller.enqueue(new Uint8Array(1));
      },
      cancel() {
        cancelled = true;
      },
    });
  });
  const reader = stream.getReader();
  await reader.read();
  await reader.cancel();
  assert.ok(cancelled);
  assert.deepEqual(started, ["one"]);
});

test("a missing or truncated source cannot produce a complete ZIP", async () => {
  for (const size of [0, 5, 7]) {
    const body = streamArchive(entries, async () =>
      size ? new Response(new Uint8Array(size)).body : undefined,
    );
    await assert.rejects(new Response(body).arrayBuffer(), /original/i);
  }
  assert.ok(fitsZip(entries));
  assert.equal(fitsZip([{ ...entries[0], size: 2 ** 32 - 50 }]), false);
});

test("photo names stay in their folder and only keep print file extensions", () => {
  assert.equal(photoFilename("Hôrka pri škole.JPEG"), "Hôrka pri škole.JPEG");
  assert.equal(photoFilename("../x\n.jpg"), ".._x_.jpg");
  assert.equal(photoFilename("image.jpg.EXE"), "image.jpg.EXE.bin");
  assert.equal(photoFilename("image.jpg.cmd "), "image.jpg.cmd .bin");
  assert.equal(photoFilename("image.jpg\u202eexe"), "image.jpg_exe.bin");
  const long = photoFilename("𐌰".repeat(10) + "a".repeat(55) + ".jpg");
  assert.equal([...long].length, 60);
  assert.doesNotThrow(() => encodeURIComponent(long));
});

test("count each print once and keep sets together even when names repeat", () => {
  const files = {
    pieces: 5,
    items: [{ name: "Leto.jpg" }, { name: "Leto.jpg", pieces: 999 }],
  };
  const line = { item: { files }, quantity: 1004, perPhoto: true };
  assert.deepEqual(printFile(line, 0, 0), {
    name: "1/1-5x-Leto.jpg",
    copies: 5,
  });
  assert.deepEqual(printFile(line, 0, 1), {
    name: "1/2-999x-Leto.jpg",
    copies: 999,
  });
  delete files.pieces;
  assert.deepEqual(printFile(line, 0, 0), {
    name: "1/1-1x-Leto.jpg",
    copies: 1,
  });
  const set = { ...line, perPhoto: false, quantity: 7 };
  assert.deepEqual(printFile(set, 1, 1), {
    name: "2-7x/2-Leto.jpg",
    copies: 7,
  });
  assert.deepEqual(printFile(set, 1, 0), {
    name: "2-7x/1-Leto.jpg",
    copies: 7,
  });
});

test("print names fit standalone downloads and count towards ZIP32 limits", () => {
  const files = { pieces: 999, items: [] };
  files.items[31000] = { name: "𐌰".repeat(100) };
  const { name } = printFile({ item: { files }, perPhoto: true }, 31000, 31000);
  assert.match(name, /^31001\/31001-999x-𐌰+\.bin$/u);
  const bytes = Buffer.byteLength(name);
  assert.ok(bytes <= 255);
  const size = 0xffffffff - 22 - 92 - 2 * bytes;
  assert.equal(fitsZip([{ name, key: "a", size }]), false);
  assert.ok(fitsZip([{ name, key: "a", size: size - 1 }]));
  const many = Array(65534).fill({ name, key: "b", size: 1 });
  assert.ok(fitsZip(many));
  assert.equal(fitsZip([...many, many[0]]), false);
});
