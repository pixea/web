import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { startShop } from "../browser/local.mjs";
import { calculate, saveFixture } from "./accounting/document.ts";
import { month } from "./accounting/month.ts";

const sale = {
  event: "supply-1",
  order: "ORDER-101",
  kind: "supply",
  currency: "EUR",
  issueDate: "2026-01-31",
  eventDate: "2026-01-30",
  seller: {
    id: "TEST-LAB",
    name: "Sample Print Lab",
    address: "Testovacia 1, Bratislava",
  },
  buyer: {
    id: "TEST-STUDIO",
    type: "business",
    name: "Demo Studio",
    address: "Skúšobná 2, Košice",
  },
  lines: [
    {
      description: "Photo print",
      quantity: 5,
      unitCents: 500,
      discountCents: 300,
      vatCents: 440,
      treatment: "Fixture-A",
    },
    {
      description: "Delivery",
      quantity: 1,
      unitCents: 300,
      discountCents: 0,
      vatCents: 60,
      treatment: "Fixture-A",
    },
  ],
  applied: [],
};
const cash = (transaction, cents, date, kind = "bank", order = sale.order) => ({
  transaction,
  kind,
  order,
  currency: "EUR",
  cents,
  date,
});
const generatedAt = "2026-04-01T10:00:00Z";
const output = process.env.ACCOUNTING_OUTPUT;
async function fixture(name, content) {
  if (!output) return;
  await mkdir(output, { recursive: true });
  await writeFile(join(output, name + ".json"), content);
}

test("test series is gapless across competing writes, invalid drafts, retries and corrections", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db
    .prepare(
      `CREATE TABLE testDocument (
    seller TEXT, series TEXT, serial INTEGER, event TEXT, data TEXT,
    PRIMARY KEY(seller,series,serial),UNIQUE(seller,event))`,
    )
    .run();
  const issue = (draft) => saveFixture(db, draft);
  const request = await issue({
    ...sale,
    kind: "proforma",
    event: "request",
    issueDate: "2026-01-15",
    eventDate: "2026-01-15",
  });
  assert.equal(request.number, null);
  assert.equal(request.deliveryReview, "outside");
  await assert.rejects(issue({ ...sale, lines: [] }));
  await assert.rejects(
    issue({ ...sale, kind: "correction", original: "TEST-987654" }),
    /Unknown original/,
  );
  const payment = cash("BANK-7", 1200, "2026-01-20");
  const applied = [{ transaction: payment.transaction, cents: payment.cents }];
  const advance = {
    ...sale,
    kind: "advance",
    event: payment.transaction,
    issueDate: payment.date,
    eventDate: payment.date,
    applied,
    lines: [
      {
        ...sale.lines[0],
        description: "Payment received",
        quantity: 1,
        unitCents: 1000,
        vatCents: 200,
        discountCents: 0,
      },
    ],
  };
  const [a, replay] = await Promise.all([issue(advance), issue(advance)]);
  assert.deepEqual(replay, a);
  assert.equal(a.number, "TEST-000001");
  assert.equal(a.balanceCents, 0);
  await db
    .prepare(
      "CREATE TRIGGER fail_write BEFORE INSERT ON testDocument BEGIN SELECT RAISE(ABORT,'offline'); END",
    )
    .run();
  await assert.rejects(issue(sale), /offline/);
  await db.prepare("DROP TRIGGER fail_write").run();
  const original = await issue({ ...sale, applied });
  assert.equal(original.number, "TEST-000002");
  assert.equal(original.netCents, 2500);
  assert.equal(original.vatCents, 500);
  assert.equal(original.grossCents, 3000);
  assert.equal(original.balanceCents, 1800);
  assert.equal(original.deliveryReview, "pending");
  assert.deepEqual(await issue({ ...sale, applied }), original);
  await assert.rejects(issue(sale), /Conflicting/);
  const different = {
    ...sale,
    event: "supply-2",
    order: "ORDER-102",
    buyer: { ...sale.buyer, type: "private" },
  };
  const adjustment = {
    ...sale,
    event: "adjustment",
    kind: "correction",
    original: original.number,
    eventDate: "2026-02-01",
    issueDate: "2026-02-01",
    lines: [
      {
        ...sale.lines[0],
        description: "Adjustment",
        unitCents: -333,
        quantity: 1,
        discountCents: 0,
        vatCents: -67,
      },
    ],
  };
  const correction = await issue(adjustment);
  assert.equal(correction.number, "TEST-000003");
  const [other, parallel] = await Promise.all([
    issue(different),
    issue({ ...different, event: "supply-3", order: "ORDER-103" }),
  ]);
  assert.deepEqual([other.number, parallel.number].sort(), [
    "TEST-000004",
    "TEST-000005",
  ]);
  assert.equal(
    (await saveFixture(db, { ...different, event: "new-series" }, "TEST-B"))
      .number,
    "TEST-B-000001",
  );
  assert.equal(
    (await issue({ ...sale, seller: { ...sale.seller, id: "TEST-OTHER" } }))
      .number,
    "TEST-000001",
  );
  assert.equal(other.deliveryReview, "outside");
  assert.equal(correction.original, original.number);
  assert.equal(original.grossCents, 3000);
  assert.equal(correction.grossCents, -400);
  const docs = [a, request, original, correction];
  const payments = [
    payment,
    cash("BANK-8", 1800, "2026-02-01"),
    cash("RETURN-9", 400, "2026-02-04", "refund"),
  ];
  assert.throws(() => month("2026-01", generatedAt, docs, []), /allocation/);
  assert.throws(
    () => month("2026-01", generatedAt, docs, [{ ...payment, order: "other" }]),
    /allocation/,
  );
  const january = month("2026-01", generatedAt, docs, payments);
  const february = month("2026-02", generatedAt, docs, payments);
  assert.deepEqual(january.report.totals, {
    opening: 0,
    supply: 3000,
    correction: 0,
    bank: 1200,
    collection: 0,
    refund: 0,
    closing: 1800,
  });
  assert.deepEqual(february.report.totals, {
    opening: 1800,
    supply: 0,
    correction: -400,
    bank: 1800,
    collection: 0,
    refund: 400,
    closing: 0,
  });
  await fixture(
    "business",
    JSON.stringify({ fixture: true, ...original }, null, 2) + "\n",
  );
  await fixture("january", january.content);
  await fixture("february", february.content);
});

test("period close carries unpaid balances, isolates unknown receipts and preserves earlier exports", () => {
  const doc = { ...calculate(sale), number: "TEST-000001" };
  const paid = cash("BANK-1", 3000, "2026-02-01");
  const partial = { ...paid, cents: 1200 };
  const delivery = cash("CARRIER-2", 1800, "2026-02-28", "collection");
  const unknown = {
    ...cash("UNKNOWN-3", 4000, "2026-02-05", "bank", null),
    photo: "sensitive",
    email: "secret",
  };
  const jan = month("2026-01", generatedAt, [doc], [paid]);
  assert.equal(jan.report.totals.closing, 3000);
  const feb = month("2026-02", generatedAt, [doc], [paid, paid]);
  assert.equal(feb.report.totals.opening, 3000);
  assert.equal(feb.report.totals.supply, 0);
  assert.deepEqual(feb.report.orders[0].documents, [doc.number]);
  assert.equal(feb.report.totals.closing, 0);
  assert.equal(
    month("2026-02", generatedAt, [doc], [partial]).report.totals.closing,
    1800,
  );
  const paidInParts = month(
    "2026-02",
    generatedAt,
    [doc],
    [unknown, partial, delivery],
  );
  assert.equal(paidInParts.report.totals.collection, 1800);
  assert.equal(paidInParts.report.totals.closing, 0);
  assert.equal(paidInParts.report.unmatched[0].reference, "UNKNOWN-3");
  assert.doesNotMatch(
    paidInParts.content,
    /secret|sensitive|Studio|Testovacia|Košice/,
  );
  assert.equal(
    paidInParts.content,
    month(
      "2026-02",
      "2026-04-02T10:00:00Z",
      [doc, doc],
      [delivery, unknown, partial],
    ).content,
  );
  assert.equal(
    jan.content,
    month("2026-01", generatedAt, [doc], [delivery, unknown, partial]).content,
  );
  assert.throws(
    () => month("2026-02", generatedAt, [doc], [paid, partial]),
    /Conflicting/,
  );
  assert.throws(() =>
    month("2026-02", generatedAt, [doc], [{ ...paid, currency: "USD" }]),
  );
});

test("document balances reflect full prepayment and reject duplicate allocations", () => {
  const paid = { transaction: "BANK-5", cents: 3000 };
  assert.equal(calculate({ ...sale, applied: [paid] }).balanceCents, 0);
  assert.throws(
    () => calculate({ ...sale, applied: [paid, paid] }),
    /allocation/,
  );
  assert.throws(() => calculate({ ...sale, kind: "correction" }), /original/);
  assert.throws(() =>
    calculate({ ...sale, lines: [{ ...sale.lines[0], discountCents: 9999 }] }),
  );
});
