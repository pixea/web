import { test } from "node:test";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";
import { fitsZip, streamArchive } from "../src/shop/archive.ts";
import {
  capacity,
  printLimit,
  selectPhotos,
  splitDelivery,
} from "../src/studios/delivery.ts";
import { inventoryState } from "../src/studios/inventory.ts";

test("a gallery product accepts the full range of selected photo counts", () => {
  const product = { min: 2, max: 4 };
  assert.deepEqual(printLimit(1, product), product);
  assert.equal(printLimit(2, product), undefined);
  assert.equal(printLimit(4, product), undefined);
  assert.deepEqual(printLimit(5, product), product);
  assert.deepEqual(printLimit(5, { max: 1 }), { min: 1, max: 1 });
  assert.deepEqual(printLimit(1, { min: 3 }), { min: 3, max: Infinity });
  assert.equal(printLimit(capacity, {}), undefined);
});

test("an old object needs a full day of orphan observations after the latest upload", () => {
  const path =
    "original/gallery/" + crypto.randomUUID() + "/" + crypto.randomUUID();
  const day = 86400000;
  const now = 5 * day;
  const orphan = (since) => ({ reason: null, since });
  const state = (audit) => inventoryState(path, day, now, audit);
  assert.equal(state(), "uncertain");
  assert.equal(state(orphan(null)), "waiting");
  assert.equal(state(orphan(day - 1)), "waiting");
  assert.equal(state(orphan(now - day + 1)), "waiting");
  assert.equal(state(orphan(now - day)), "unreferenced");
  assert.equal(state({ reason: "cart", since: day }), "cart");
  assert.equal(inventoryState(path, now, now, orphan(day)), "recent");
  assert.equal(
    inventoryState(path + "/other", day, now, orphan(day)),
    "uncertain",
  );
});

const photos = Array.from({ length: capacity }, (_, i) => ({
  id: String(i),
  name: "Trail.jpg",
  size: 4096,
}));
const content = (id) =>
  new Uint8Array(4096)
    .fill(Number(id) % 256)
    .map((value, index) => (index ? value : Math.floor(Number(id) / 256)));

test("delivery of 500 duplicate names streams each original once", async (t) => {
  let reads = 0;
  let bytes = 0;
  const cpu = process.cpuUsage();
  const rss = process.memoryUsage().rss;
  const parts = splitDelivery(photos);
  assert.equal(parts.length, 5);
  const seen = new Set();
  for (const part of parts) {
    const entries = part.photos.map((photo, i) => ({
      name: i + "-" + photo.name,
      key: photo.id,
      size: photo.size,
    }));
    const body = streamArchive(entries, async (key) => {
      reads++;
      return new Response(content(key)).body;
    });
    const data = new Uint8Array(await new Response(body).arrayBuffer());
    bytes += data.length;
    const files = unzipSync(data);
    assert.equal(Object.keys(files).length, entries.length);
    for (const entry of entries) {
      assert.deepEqual(files[entry.name], content(entry.key));
      seen.add(entry.key);
    }
  }
  assert.equal(reads, 500);
  assert.equal(seen.size, 500);
  const delta = process.cpuUsage(cpu);
  t.diagnostic(
    JSON.stringify({
      bytes,
      reads,
      parts: parts.length,
      cpuMs: (delta.user + delta.system) / 1000,
      rssChange: process.memoryUsage().rss - rss,
    }),
  );
});

test("part sizes account for a simulated 4 GiB delivery and limited selections", () => {
  const large = photos.map((photo) => ({ ...photo, size: 10_000_000 }));
  const parts = splitDelivery(large);
  assert.ok(parts.reduce((sum, p) => sum + p.size, 0) > 2 ** 32);
  assert.deepEqual(
    parts.flatMap((p) => p.photos),
    large,
  );
  for (const part of parts) {
    assert.ok(part.photos.length <= 100 && part.size <= 1_000_000_000);
    assert.ok(
      fitsZip(part.photos.map((photo) => ({ ...photo, key: photo.id }))),
    );
  }
  const exact = large
    .slice(0, 51)
    .map((photo) => ({ ...photo, size: 20_000_000 }));
  assert.deepEqual(
    splitDelivery(exact).map((p) => p.size),
    [1_000_000_000, 20_000_000],
  );
  assert.deepEqual(selectPhotos(photos, null), photos);
  assert.deepEqual(selectPhotos(photos, "499"), [photos[499]]);
  assert.deepEqual(selectPhotos(photos, "0,3,7"), [
    photos[0],
    photos[3],
    photos[7],
  ]);
  for (const only of [
    "",
    "0,0",
    "2,1",
    "500",
    "../",
    "1,5,999",
    "-1",
    "null",
    "1.5",
  ])
    assert.equal(selectPhotos(photos, only), undefined);
});
