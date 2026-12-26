import { test } from "node:test";
import assert from "node:assert/strict";
import { fitsZip, streamArchive } from "../src/shop/archive.ts";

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
