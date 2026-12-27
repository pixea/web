import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fitsZip,
  photoFilename,
  printFile,
  streamArchive,
} from "../src/shop/archive.ts";

const entries = [
  { name: "1/a.jpg", key: "one", size: 6 },
  { name: "2/b.jpg", key: "two", size: 6 },
];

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
