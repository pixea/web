import { test } from "node:test";
import assert from "node:assert/strict";
import { photoFit } from "../src/utils/photo-fit.ts";

test("estimate resolution from the oriented original and printable area", () => {
  for (const [width, height] of [
    [1000, 1500],
    [1500, 1000],
  ]) {
    const original = { width, height, density: 300 };
    const small = photoFit(original, [100, 150]);
    const large = photoFit(original, [300, 200]);
    assert.equal(small.ppi, 254);
    assert.equal(small.soft, false);
    assert.equal(large.ppi, 127);
    assert.equal(large.soft, true);
    assert.equal(large.trimX + large.trimY, 0);
  }
  for (const metadata of [
    undefined,
    { width: 500 },
    { height: 1500, width: 0 },
    { width: Object(), height: 300 },
  ])
    assert.equal(photoFit(metadata, [100, 150]), undefined);
});

test("centered full-bleed estimates trim opposite edges and keep the original", () => {
  const original = Object.freeze({ width: 3600, height: 2700 });
  const landscape = photoFit(original, [150, 100]);
  assert.equal(landscape.trimX, 0);
  assert.equal(landscape.trimY, 150);
  assert.equal(landscape.soft, false);
  const portrait = photoFit({ width: 2700, height: 3600 }, [150, 100]);
  assert.equal(portrait.trimX, 150);
  assert.equal(portrait.trimY, 0);
  assert.equal(photoFit({ width: 3600, height: 2400 }, [150, 100]).trimY, 0);
  assert.equal(photoFit(original, [150, 150]).trimX, 450);
  assert.equal(photoFit(original, [120, 90]).trimY, 0);
  const both = photoFit({ width: 800, height: 600 }, [150, 100]);
  assert.ok(both.soft && both.trimY > 0);
});
