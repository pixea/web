import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  summarize,
  monthly,
  capture,
  saved,
  validPeriod,
} from "../src/shop/accounting/month.ts";
import { csvFiles } from "../src/shop/accounting/csv.ts";

test("monthly balances carry a partial receipt, never double-count advances and separate the refund", () => {
  const items = [
    ["advance", "2026-01-20", 1200],
    ["transfer", "2026-01-19T23:11:00.000Z", 1200],
    ["supply", "2026-01-31", 3000],
    ["collection", "2026-01-31T23:00:00.000Z", 1800],
    ["correction", "2026-02-01", -400],
    ["refund", "2026-02-04T08:00:00Z", 400],
  ].map(([kind, date, cents], i) => ({
    order: "0000000021",
    reference: "d" + i,
    kind,
    date,
    cents,
  }));
  const jan = summarize("2026-01", items, []);
  assert.equal(jan.totals.closing, 1800);
  assert.equal(jan.entries.length, 3);
  const feb = summarize("2026-02", items, []);
  assert.equal(feb.totals.opening, 1800);
  assert.equal(feb.totals.closing, 0);
  assert.equal(feb.totals.refund, 400);
  assert.equal(feb.entries.length, 3);
  assert.equal(feb.totals.collection, 1800);
  assert.equal(feb.totals.correction, -400);
  assert.equal(validPeriod("2026-13"), false);
  assert.equal(validPeriod("2026-1"), false);
  assert.equal(validPeriod("2099-01"), false);
});

test("one saved edition survives late bank entries, with private fields excluded and cells escaped", async (t) => {
  const { db, close } = await startShop({ invoices: true });
  t.after(close);
  const period = "2026-02";
  const at = Date.parse("2026-02-20T12:10:00Z");
  const stamp = "2026-02-10T12:15:00Z";
  const first = await monthly(db, period, at);
  await db
    .prepare(
      `INSERT INTO "order"(id,reference,snapshot,total,email,paid,settledAt,settledCents,settledBy) VALUES('test','0000074123',?,2800,'private@example.invalid',1,?,2800,'fio:fio:50')`,
    )
    .bind(
      JSON.stringify({
        checkout: { payment: "transfer", email: "private@example.invalid" },
      }),
      stamp,
    )
    .run();
  await db
    .prepare(
      "INSERT INTO bankMovement(id,source,booked,reference,cents,currency,reason) VALUES ('fio:48','fio',?,'=BAD()',820,'EUR','unknown')",
    )
    .bind(stamp)
    .run();
  assert.equal(await capture(db, "staff", period, first.revision), null);
  const second = await monthly(db, period, at);
  const [a, b] = await Promise.all([
    capture(db, "staff", period, second.revision),
    capture(db, "staff", period, second.revision),
  ]);
  assert.deepEqual(a, b);
  assert.ok(a);
  assert.equal(a.report.totals.transfer, 2800);
  assert.equal(a.report.exceptions.length, 1);
  assert.equal(a.report.totals.closing, -2800);
  assert.equal(a.report.entries[0].reference, "payment:fio:50");
  const files = csvFiles(a);
  assert.equal(Object.keys(files).length, 5);
  assert.match(
    new TextDecoder().decode(files["na-kontrolu.csv"]),
    /"'=BAD\(\)"/,
  );
  assert.doesNotMatch(JSON.stringify(a), /private@/);
  await db.prepare("UPDATE bankMovement SET reviewed=?").bind(stamp).run();
  assert.notEqual((await monthly(db, period, at)).revision, second.revision);
  assert.deepEqual(await saved(db, period, second.revision), a);
  assert.equal(await saved(db, "2026-01", second.revision), null);
  assert.equal(
    await db.prepare("SELECT COUNT(*) n FROM accountingReport").first("n"),
    1,
  );
});
