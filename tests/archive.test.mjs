import { test } from "node:test";
import assert from "node:assert/strict";
import { fitsZip, photoFilename, streamArchive } from "../src/shop/archive.ts";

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
