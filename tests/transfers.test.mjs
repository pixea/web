import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { importBooked } from "../src/shop/transfers.ts";

test("bank statement position advances once with exact matches and separate exceptions", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  for (const id of [1, 2, 3, 4, 5, 6]) {
    await db
      .prepare(
        `INSERT INTO "order"(id,reference,total,snapshot,email,phone,created) VALUES(?,?,?,?,?,?,'2026-01-01T10:00:00Z')`,
      )
      .bind(
        String(id),
        String(id).padStart(10, "0"),
        id === 5 ? 1700 : 1800,
        JSON.stringify({
          total: 1800,
          checkout: { payment: id === 4 ? "collection" : "transfer" },
        }),
        "example@example.invalid",
        "test",
      )
      .run();
  }
  const row = (id, reference, cents = 1800, currency = "EUR") => ({
    id,
    reference,
    cents,
    currency,
    booked: "2026-01-02T00:00:00Z",
  });
  const page = {
    source: "test",
    after: "",
    cursor: "page1",
    movements: [
      row("a", "2"),
      row("b", "3", 1700),
      row("c", "4"),
      row("d", "5"),
      row("e", "6", 1850),
      row("f", "2"),
      row("g", null),
      row("h", "1", 1800, "CZK"),
      row("i", "2", -1800),
      row("j", "3"),
    ],
  };
  assert.deepEqual(
    (
      await Promise.all([importBooked(db, page), importBooked(db, page)])
    ).sort(),
    [false, true],
  );
  const movements = async () =>
    (
      await db.prepare("SELECT reason FROM bankMovement ORDER BY id").all()
    ).results.map((r) => r.reason);
  assert.deepEqual(await movements(), [
    "matched",
    "partial",
    "method",
    "changed",
    "excess",
    "settled",
    "unknown",
    "currency",
    "reversal",
    "ambiguous",
  ]);
  const paid = async () =>
    (await db.prepare('SELECT id,settledCents FROM "order" WHERE paid=1').all())
      .results;
  assert.deepEqual(await paid(), [{ id: "2", settledCents: 1800 }]);
  assert.equal(
    await importBooked(db, {
      ...page,
      after: "missing",
      cursor: "late",
      movements: [row("k", "1")],
    }),
    false,
  );
  assert.equal((await movements()).length, 10);
  const next = { ...page, after: "page1", cursor: "page2" };
  await assert.rejects(
    importBooked(db, {
      ...next,
      movements: [row("k", "1"), row("bad", "1", 1.01)],
    }),
  );
  assert.equal(
    await db.prepare("SELECT cursor FROM bankSync").first("cursor"),
    "page1",
  );
  assert.equal(await importBooked(db, next), true);
  assert.equal(
    await db
      .prepare("SELECT count(invoiceEvent) n FROM bankMovement")
      .first("n"),
    1,
  );
  assert.equal(
    await db.prepare("SELECT cursor FROM bankSync").first("cursor"),
    "page2",
  );
  assert.equal((await paid()).length, 1);
});
