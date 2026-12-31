import test from "node:test";
import assert from "node:assert/strict";
import { inspect, inventorySql } from "../retention/storage.mjs";
import { startShop } from "../browser/local.mjs";
import { commitOrder } from "../src/shop/submit.ts";

test("D1 accepts only the reviewed revision, with two durable mail intents", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const product = await db.prepare("SELECT * FROM product").first();
  for (const key of ["name", "size", "configuration", "files", "pricing"])
    product[key] = JSON.parse(product[key]);
  for (const user of [false, true]) {
    const source = user ? "user" : "guest";
    const content = {
      id: crypto.randomUUID(),
      items: [
        {
          id: "test",
          productId: "sample",
          files: { items: [{ s3Key: "shared" }, { s3Key: "shared" }] },
        },
      ],
      saved: new Date().toISOString(),
    };
    const cart = { content, source };
    const account = crypto.randomUUID();
    const key = crypto.randomUUID();
    const snapshot = {
      total: 1234,
      lines: [{ item: content.items[0] }],
      checkout: {
        email: "buyer@example.invalid",
        phone: "1234567",
        delivery: "courier",
        address: {},
      },
    };
    await db
      .prepare(
        user
          ? "INSERT INTO user(id,cart) VALUES (?,?)"
          : 'INSERT INTO "guest-cart"(id,content) VALUES (?,?)',
      )
      .bind(account, JSON.stringify(content))
      .run();
    const accept = (active = cart, catalog = product) =>
      commitOrder(db, active, account, source, key, snapshot, [catalog]);
    const count = async () =>
      await db
        .prepare('SELECT count(*) n FROM "order" WHERE checkoutKey=?')
        .bind(key)
        .first("n");
    assert.equal(
      await accept({ ...cart, content: { ...content, saved: "old" } }),
      null,
    );
    assert.equal(
      await accept(cart, { ...product, pricing: { formula: "1" } }),
      null,
    );
    assert.equal(
      await accept({ ...cart, source: user ? "guest" : "user" }),
      null,
    );
    await db
      .prepare(
        "CREATE TRIGGER stop_mail BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT,'offline'); END",
      )
      .run();
    await assert.rejects(accept(), /offline/);
    await db.prepare("DROP TRIGGER stop_mail").run();
    assert.equal(await count(), 0);
    const results = await Promise.all([accept(), accept()]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(await accept(), null);
    assert.equal(await count(), 1);
    const order = await db
      .prepare('SELECT * FROM "order" WHERE checkoutKey=?')
      .bind(key)
      .first();
    assert.equal(order.id, results.find(Boolean));
    assert.equal(order.paid, 0);
    assert.equal(order.status, "new");
    assert.deepEqual(JSON.parse(order.snapshot), snapshot);
    // Exercise both queries in D1, which has a lower compound SELECT limit than SQLite.
    assert.equal(await inspect(db, "shared", Date.now()), "protected");
    const file = { path: "original/shared", key: "shared" };
    assert.equal(
      await db
        .prepare(inventorySql)
        .bind(JSON.stringify([file]), Date.now())
        .first("reason"),
      "order",
    );
    assert.deepEqual(
      (
        await db
          .prepare("SELECT objectKey FROM orderPhoto WHERE orderId=?")
          .bind(order.id)
          .all()
      ).results,
      [{ objectKey: "shared" }],
    );
    assert.equal(
      await db
        .prepare("SELECT count(DISTINCT staff) n FROM outbox WHERE orderId=?")
        .bind(order.id)
        .first("n"),
      2,
    );
    assert.equal(
      await db
        .prepare("SELECT count(*) n FROM outbox WHERE orderId=?")
        .bind(order.id)
        .first("n"),
      2,
    );
  }
});
