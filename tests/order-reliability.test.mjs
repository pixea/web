import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  cancelOrder,
  changeStatus,
  togglePhotoHold,
} from "../src/shop/lifecycle.ts";
import { nextStatuses } from "../src/shop/sequence.ts";
import { abandonedMail, deliver } from "../src/shop/outbox.ts";

const day = 86400000;
async function setup(t, preview = false) {
  const shop = await startShop({ checkout: true, preview });
  t.after(shop.close);
  const { db } = shop;
  const snapshot = {
    locale: "en",
    lines: [],
    checkout: {
      delivery: "courier",
      payment: "collection",
      email: "buyer@example.invalid",
    },
    destination: "Test",
    deliveryFee: 300,
    total: 300,
  };
  await db
    .prepare(
      `INSERT INTO "order"(id,reference,snapshot,total,email,created) VALUES('o','2601001234',?,300,?,'2025-01-01T00:00:00Z')`,
    )
    .bind(JSON.stringify(snapshot), snapshot.checkout.email)
    .run();
  return shop;
}

test("a request opened after the staff page was loaded blocks delivery and cancellation atomically", async (t) => {
  const { db } = await setup(t);
  const order = { id: "o", revision: 0, status: "new" };
  const now = Date.now();
  const status = () =>
    db
      .prepare('SELECT revision,status,photoExpires,photoHold FROM "order"')
      .first();
  const count = () => db.prepare("SELECT count(*) n FROM outbox").first("n");
  assert.ok(nextStatuses(order.status, false).includes("delivered"));
  await db
    .prepare(
      "INSERT INTO orderCorrection(id,orderId,version,flags) VALUES('c','o',1,'[]')",
    )
    .run();
  assert.ok(!nextStatuses(order.status, true).includes("delivered"));
  assert.equal(await changeStatus(db, order, "delivered", "", now), false);
  assert.equal(await cancelOrder(db, "o", 0, "", now), false);
  assert.deepEqual(await status(), {
    revision: 0,
    status: "new",
    photoExpires: null,
    photoHold: 0,
  });
  assert.equal(await count(), 0);
  await db
    .prepare(
      "UPDATE orderCorrection SET submittedAt=datetime('now'),response='{}'",
    )
    .run();
  assert.equal(await changeStatus(db, order, "delivered", "", now), true);
  assert.equal(await changeStatus(db, order, "delivery", "", now), false);
  const completed = await status();
  assert.equal(completed.photoExpires, now + 60 * day);
  assert.equal(
    await changeStatus(db, { ...completed, id: "o" }, "new", "no", now),
    false,
  );
  assert.equal(
    await changeStatus(
      db,
      { ...completed, id: "o" },
      "delivered",
      "reply",
      now + day,
    ),
    true,
  );
  assert.equal((await status()).photoExpires, completed.photoExpires);
  assert.equal(await count(), 2);
  await togglePhotoHold(db, "o", false, now + 67 * day);
  assert.equal((await status()).photoHold, 0);
  await togglePhotoHold(db, "o", false, now + 66 * day);
  assert.equal((await status()).photoHold, 1);
});

for (const preview of [false, true])
  test(
    "built Worker recovers abandoned first attempts only in production, preview=" +
      preview,
    async (t) => {
      const { db, mf, mail, origin } = await setup(t, preview);
      const now = Date.now();
      const at = (minutes) => new Date(now - minutes * 60000).toISOString();
      await db
        .prepare(
          `INSERT INTO outbox(id,orderId,staff,status,revision,created,tried,lease) VALUES
    ('buyer','o',0,'new',0,NULL,NULL,NULL),
    ('later','o',0,'processed',1,?,NULL,NULL),
    ('shop','o',1,'new',0,?,?,'interrupted')`,
        )
        .bind(at(8), at(9), at(7))
        .run();
      assert.deepEqual(
        (await abandonedMail(db, now)).map((row) => row.id),
        ["buyer", "shop"],
      );
      assert.equal(
        (await fetch(origin + "/api/internal/order-mail", { method: "POST" }))
          .status,
        404,
      );
      assert.equal(mail.length, 0);
      const worker = await mf.getWorker();
      const tick = () =>
        worker.scheduled({ scheduledTime: now, cron: "*/5 * * * *" });
      await tick();
      if (preview) return assert.equal(mail.length, 0);
      assert.equal(mail.length, 2);
      assert.deepEqual(
        (await abandonedMail(db, now)).map((row) => row.id),
        ["later"],
      );
      await tick();
      await tick();
      assert.equal(mail.length, 3);
      assert.equal(
        await db
          .prepare("SELECT count(*) n FROM outbox WHERE sent IS NULL")
          .first("n"),
        0,
      );
      assert.equal(
        (await fetch(origin + "/api/internal/order-mail", { method: "POST" }))
          .status,
        404,
      );
    },
  );

test("recovery respects the queue head, first-attempt delay, payload races and cancellation", async (t) => {
  const { db } = await setup(t);
  const now = Date.now();
  const at = (minutes) => new Date(now - minutes * 60000).toISOString();
  await db
    .prepare(
      `INSERT INTO outbox(id,orderId,staff,status,revision,created) VALUES
    ('head','o',0,'new',0,?),('staff','o',1,'new',0,?),('next','o',0,'prepared',1,?)`,
    )
    .bind(at(6), at(4), at(6))
    .run();
  assert.deepEqual(
    (await abandonedMail(db, now)).map((row) => row.id),
    ["head"],
  );
  await db
    .prepare("UPDATE outbox SET tried=?,payload=? WHERE id='head'")
    .bind(at(5), JSON.stringify({ firstAttemptAt: now - 5 * 60000 }))
    .run();
  let called = false;
  await deliver(
    db,
    "o",
    false,
    async () => {},
    async () => {
      called = true;
    },
    "head",
    true,
  );
  assert.equal(called, false);
  assert.deepEqual(await abandonedMail(db, now), []);
  assert.equal(await cancelOrder(db, "o", 0, "", now), true);
  assert.deepEqual(
    (await abandonedMail(db, now + day)).map((row) => row.id),
    ["cancelled-o"],
  );
});
