import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { lookupTransfer, linkTransfer } from "../src/shop/transfer-link.ts";
import { reviewTransfer } from "../src/shop/transfer-review.ts";

const iban = "SK5983300000000000000001";
const ref = "2600000035";
test("link only an exact transfer by explicit order number, with a stale-write guard and one settlement", async (t) => {
  const { db, close, mail } = await startShop({ matchedBank: true });
  t.after(close);
  await db
    .prepare(
      `INSERT INTO "order" (id,reference,snapshot,total,email,created) VALUES('A',?,?,1390,'test@example.invalid','2026-03-29T20:00:00Z')`,
    )
    .bind(
      ref,
      JSON.stringify({
        total: 1390,
        bank: { iban },
        checkout: { payment: "transfer" },
      }),
    )
    .run();
  const insert = (id, change = {}) => {
    const row = {
      cents: 1390,
      booked: "2026-03-28T23:00:00Z",
      currency: "EUR",
      reason: "unknown",
      source: "fio",
      ...change,
    };
    return db
      .prepare(
        "INSERT INTO bankMovement(id,source,booked,cents,currency,reason) VALUES(?,?,?,?,?,?)",
      )
      .bind(
        "fio:" + id,
        row.source,
        row.booked,
        row.cents,
        row.currency,
        row.reason,
      )
      .run();
  };
  await insert(1);
  const target = await lookupTransfer(db, "fio:1", ref, iban);
  assert.equal(target.email, "test@example.invalid");
  assert.equal(await lookupTransfer(db, "fio:1", ref, "other"), null);
  const request = {
    target,
    version: 0,
  };
  const confirm = (extra = {}, id = "fio:1") =>
    linkTransfer(db, id, { ...request, ...extra }, iban, "staff");
  let i = 1;
  for (const change of [
    { cents: 2000 },
    { cents: 300 },
    { booked: "2026-03-27T23:00:00Z" },
    { currency: "CZK" },
    { source: "test" },
    { reason: "settled" },
    { reason: "partial" },
    { reason: "ambiguous" },
    { reason: "changed" },
    { reason: "reversal" },
  ]) {
    await insert(++i, change);
    assert.equal(await confirm({}, "fio:" + i), false);
  }
  for (const change of [
    { version: 10 },
    { note: "x".repeat(501) },
    { target: { ...target, id: "B" } },
    { target: { ...target, revision: 41 } },
  ]) {
    assert.equal(await confirm(change), false);
  }
  await db.prepare('UPDATE "order" SET paid=1').run();
  assert.equal(await confirm(), false);
  await db.prepare('UPDATE "order" SET paid=0').run();
  assert.equal(
    await reviewTransfer(db, "fio:1", "staff", 0, "link", "skip verification"),
    false,
  );
  assert.equal(
    await reviewTransfer(
      db,
      "fio:1",
      "staff",
      0,
      "note",
      "Accountant checking",
    ),
    true,
  );
  assert.equal(await confirm(), false);
  assert.deepEqual(
    (
      await Promise.all([
        confirm({ version: 1 }),
        confirm({ version: 1, note: "  " }),
      ])
    ).sort(),
    [false, true],
  );
  const result = await db
    .prepare('SELECT settledAt,settledBy,settledCents,paid FROM "order"')
    .first();
  assert.deepEqual(result, {
    settledAt: "2026-03-28T23:00:00Z",
    settledBy: "fio:fio:1",
    settledCents: 1390,
    paid: 1,
  });
  const m = await db
    .prepare("SELECT * FROM bankMovement WHERE id='fio:1'")
    .first();
  assert.equal(m.invoiceEvent, "payment:fio:1");
  assert.equal(m.reference, null);
  assert.equal(m.reviewer, "staff");
  assert.deepEqual(
    JSON.parse(m.decision).entries.map((x) => x.kind),
    ["note", "link"],
  );
  assert.equal(mail.length, 0);
});
