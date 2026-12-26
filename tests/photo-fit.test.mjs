import { test } from "node:test";
import assert from "node:assert/strict";
import {
  photoFit,
  sharperSize,
  cropArea,
  printCrop,
} from "../src/utils/photo-fit.ts";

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

test("suggest the largest sharp size that preserves framing", () => {
  const photo = { width: 2040, height: 1360 };
  const rectangle = { dimensions: [100, 150] };
  const square = { dimensions: [150, 150] };
  const sizes = [
    rectangle,
    { dimensions: [100, 100] },
    { dimensions: [180, 180] },
    square,
  ];
  assert.equal(sharperSize(photo, [200, 200], sizes), square);
  assert.equal(sharperSize(photo, [300, 200], sizes), rectangle);
  assert.equal(sharperSize(photo, [200, 200], [rectangle]), undefined);
  assert.equal(sharperSize(photo, [100, 100], sizes), undefined);
  assert.equal(sharperSize(undefined, [200, 200], sizes), undefined);
});

test("crop position stays within the oriented original and carries pixel coordinates to the lab", () => {
  const size = [100, 100];
  const metadata = { width: 2040, height: 1360 };
  const crop = { x: 75, y: 50 };
  const fit = photoFit(metadata, size);
  assert.equal(cropArea(fit).left, 340);
  const area = cropArea(fit, crop);
  assert.deepEqual([area.left, area.right, area.width], [510, 170, 1360]);
  assert.match(
    printCrop({ metadata, crop }, size, "sk"),
    /zľava 510 px, zhora 0 px · výrez 1360 × 1360 px/,
  );
  const tall = photoFit({ height: 2041, width: 1360 }, size);
  assert.equal(cropArea(tall, { x: 50, y: 100 }).top, 681);
  assert.equal(cropArea(tall, { x: 50, y: 0 }).bottom, 681);
  assert.equal(printCrop({ metadata, crop }, [100, 150], "en"), undefined);
});
