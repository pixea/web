import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  inspectPhoto,
  reviewQueue,
  sharpLimits,
  waitingForReview,
} from "../src/shop/photo-review.ts";

const photo = (width, height, crop) => ({ metadata: { width, height }, crop });

test("only photos with a reason ask for a person", () => {
  const concerns = (...args) => inspectPhoto(...args).concerns;
  const print = [100, 150];
  assert.deepEqual(concerns(photo(3000, 2000), print), []);
  // A phone's 4:3 photo loses a little on every 10 × 15 print.
  assert.deepEqual(concerns(photo(4000, 3000), print), []);
  assert.deepEqual(concerns(photo(300, 200), print), ["soft"]);
  assert.deepEqual(concerns(photo(4000, 2250), print), ["crop"]);
  assert.deepEqual(concerns(photo(4000, 2250, { x: 20, y: 50 }), print), []);
  assert.deepEqual(concerns(photo(400, 200), print), ["soft", "crop"]);
  assert.deepEqual(concerns({}, print), ["unknown"]);
  assert.deepEqual(concerns(photo(300, 200), print, true), ["missing"]);
  assert.equal(inspectPhoto(photo(4000, 2000), print).trimmed, 25);
});

test("the sharp limits agree with the check", () => {
  const { pixels, centimetres } = sharpLimits(
    { width: 1500, height: 1000 },
    [150, 100],
  );
  assert.deepEqual(pixels, [788, 1182]);
  assert.deepEqual(centimetres, [12, 19]);
  assert.deepEqual(
    inspectPhoto(photo(pixels[1], pixels[0]), [100, 150]).concerns,
    [],
  );
});

test("the queue is oldest first and leaves out what waits for the customer", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  for (const [id, status, day, cancelled] of [
    ["late", "new", 3, null],
    ["early", "new", 1, null],
    ["asked", "new", 2, null],
    ["printing", "processed", 1, null],
    ["cancelled", "new", 1, 1],
  ])
    await db
      .prepare(
        `INSERT INTO "order"(id,email,total,reference,snapshot,status,created,cancelledAt)
        VALUES(?,'buyer@example.invalid',1,?,'{}',?,?,?)`,
      )
      .bind(id, id, status, `2026-01-0${day}T09:00:00Z`, cancelled)
      .run();
  await db
    .prepare("INSERT INTO user(id,email) VALUES('staff','s@example.invalid')")
    .run();
  await db
    .prepare(
      `INSERT INTO orderCorrection(id,orderId,version,requestedBy,flags)
      VALUES('c','asked',1,'staff','[]')`,
    )
    .run();
  const ids = async () => (await reviewQueue(db)).map(({ id }) => id);
  assert.deepEqual(await ids(), ["early", "late"]);
  assert.equal(await waitingForReview(db), 2);
  await db.prepare("UPDATE orderCorrection SET submittedAt='2026'").run();
  assert.deepEqual(await ids(), ["early", "asked", "late"]);
});
