import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  captureLastMonth,
  markSent,
  monthly,
  savedMonths,
  sentMonth,
} from "../src/shop/accounting/month.ts";
import { attentionKey, nextOpening } from "../src/shop/attention.ts";
import { handOver, handoverState } from "../src/shop/handover.ts";
import { postpone, splitPostponed } from "../src/shop/postpone.ts";
import { inCarts } from "../src/shop/products/order.ts";
import {
  keepVersion,
  productHistory,
  versionValue,
} from "../src/shop/products/versions.ts";

test("daily staff tools keep the data they move safe", async (t) => {
  const { db, close } = await startShop({ invoices: true });
  t.after(close);

  await t.test("a problem comes back when the shop opens", async () => {
    // Friday afternoon, so the next opening is on Monday.
    const now = Date.parse("2026-02-06T15:00:00+01:00");
    const monday = Date.parse("2026-02-09T08:00:00+01:00");
    assert.equal(nextOpening(now), monday);
    // Also in the early morning, when the shop opens later the same day.
    assert.equal(
      nextOpening(Date.parse("2026-02-05T06:00:00+01:00")),
      Date.parse("2026-02-06T08:00:00+01:00"),
    );
    const item = {
      reason: "mail",
      since: "2026-02-06T10:00:00Z",
      reference: "#1",
      href: "/orders",
      orderId: "1",
    };
    const sources = { mail: [item], verteco: undefined };
    await postpone(db, [attentionKey(item)], true, "admin", undefined, now);
    const off = await splitPostponed(db, sources, now);
    assert.deepEqual(off.sources.mail, []);
    assert.equal(off.postponed[0].until, monday);
    const later = { ...item, since: "2026-02-06T14:30:00Z" };
    const fresh = await splitPostponed(db, { mail: [later] }, now);
    assert.equal(fresh.sources.mail.length, 1);
    assert.equal(
      (await splitPostponed(db, sources, monday)).sources.mail.length,
      1,
    );
    await postpone(db, [attentionKey(item)], false, "admin", undefined, now);
    assert.equal(
      (await splitPostponed(db, sources, now)).sources.mail.length,
      1,
    );
  });

  await t.test("a cart moves once and never over another", async () => {
    const cart = (name) =>
      JSON.stringify({
        id: "c",
        revision: 3,
        items: [
          {
            id: name,
            productId: "prints",
            files: { pieces: 1, items: [{ s3Key: name }] },
          },
        ],
        saved: "2026-02-01T00:00:00.000Z",
      });
    for (const [id, value] of [
      ["staff", cart("mine")],
      ["jana", null],
      ["peter", cart("his")],
    ])
      await db
        .prepare("INSERT INTO user(id,email,cart) VALUES(?,?,?)")
        .bind(id, id + "@example.invalid", value)
        .run();
    const read = (id) =>
      db
        .prepare("SELECT cart FROM user WHERE id=?")
        .bind(id)
        .first("cart")
        .then((value) => value && JSON.parse(value));
    const now = Date.parse("2026-02-10T10:00:00Z");
    assert.deepEqual(await handoverState(db, "staff", "peter"), {
      items: 1,
      busy: true,
    });
    assert.equal(await handOver(db, "staff", "peter", "sk", now), "busy");
    assert.equal((await read("staff")).items[0].id, "mine");
    assert.equal((await read("peter")).items[0].id, "his");
    assert.deepEqual(await inCarts(db, now), { prints: 2 });
    assert.equal(await handOver(db, "staff", "jana", "sk", now), "done");
    assert.equal(await read("staff"), null);
    const given = await read("jana");
    assert.equal(given.items[0].id, "mine");
    assert.equal(given.saved, "2026-02-10T10:00:00.000Z");
    assert.equal(await handOver(db, "staff", "jana", "sk", now), "empty");
  });

  await t.test("a finished month is kept once and marked as sent", async () => {
    const at = Date.parse("2026-03-02T03:17:00Z");
    assert.equal(await captureLastMonth(db, at), false, "an empty month");
    const stamp = "2026-02-10T12:15:00Z";
    await db.batch([
      db
        .prepare(
          `INSERT INTO "order"(id,reference,snapshot,total,email,paid,settledAt,settledCents,settledBy) VALUES('month','0000074124',?,2800,'a@example.invalid',1,?,2800,'fio:fio:60')`,
        )
        .bind(
          JSON.stringify({
            checkout: { payment: "transfer", email: "a@example.invalid" },
          }),
          stamp,
        ),
      db
        .prepare(
          "INSERT INTO bankMovement(id,source,booked,cents,currency,orderId,reason) VALUES('fio:60','fio',?,2800,'EUR','month','matched')",
        )
        .bind(stamp),
    ]);
    assert.equal(
      await captureLastMonth(db, Date.parse("2026-03-15T03:17:00Z")),
      false,
      "only in the first days",
    );
    assert.equal(await captureLastMonth(db, at), true);
    assert.equal(await captureLastMonth(db, at), false);
    const { revision } = await monthly(db, "2026-02", at);
    assert.equal(await markSent(db, "admin", "2026-02", "old", at), false);
    assert.equal(await markSent(db, "admin", "2026-02", revision, at), true);
    assert.deepEqual(await sentMonth(db, "2026-02"), { revision, sentAt: at });
    const [month] = await savedMonths(db);
    assert.equal(month.period, "2026-02");
    assert.equal(month.sentAt, at);
    await markSent(db, "admin", "2026-02", null, at);
    assert.equal(await sentMonth(db, "2026-02"), null);
  });

  await t.test("product versions say what changed", async () => {
    await db
      .prepare(
        "INSERT OR IGNORE INTO user(id,email,name) VALUES('admin','admin@example.invalid','Eva')",
      )
      .run();
    const row = await db.prepare("SELECT * FROM product LIMIT 1").first();
    const product = {
      ...row,
      name: JSON.parse(row.name),
      size: JSON.parse(row.size),
    };
    const stale = { ...product, updated: "another" };
    await keepVersion(db, stale, "admin").run();
    assert.deepEqual(await productHistory(db, product), []);
    await keepVersion(db, product, "admin", 5).run();
    const reordered = {
      ...product,
      name: { sk: product.name.sk, en: product.name.en },
    };
    assert.deepEqual(await productHistory(db, reordered), []);
    const next = { ...product, name: { sk: "Nové", en: "New" } };
    const [version] = await productHistory(db, next);
    assert.deepEqual(
      { ...version, id: 1 },
      { id: 1, at: 5, by: "Eva", changed: ["name"] },
    );
    assert.deepEqual(
      (await versionValue(db, product.id, version.id)).name,
      product.name,
    );
    assert.equal(await versionValue(db, "other", version.id), undefined);
  });
});
