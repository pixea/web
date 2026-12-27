import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { startShop } from "../browser/local.mjs";
import { calculate, saveFixture } from "./accounting/document.ts";
import { month } from "./accounting/month.ts";
import { localDelivery } from "./accounting/delivery.ts";

const sale = {
  event: "supply-1",
  order: "ORDER-101",
  kind: "supply",
  currency: "EUR",
  issueDate: "2026-01-31",
  recordedAt: "2026-01-31T12:00:00Z",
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
  recordedAt: date + "T09:00:00Z",
  kind,
  order,
  currency: "EUR",
  cents,
  date,
});
const generatedAt = "2026-04-01T10:00:00Z";
const output = process.env.ACCOUNTING_OUTPUT;
async function fixture(name, content) {
  if (output) {
    await mkdir(output, { recursive: true });
    await writeFile(join(output, name + ".json"), content);
  }
  const sample = new URL(
    "../docs/ux/review/09/" + name + ".json",
    import.meta.url,
  );
  assert.equal(content, await readFile(sample, "utf8"));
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
    recordedAt: "2026-01-15T10:00:00Z",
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
    recordedAt: "2026-01-20T10:00:00Z",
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
  const finalSale = {
    ...sale,
    applied: [{ ...applied[0], advance: a.number }],
  };
  await assert.rejects(
    issue({ ...finalSale, order: "ORDER-WRONG" }),
    /Unknown original/,
  );
  await assert.rejects(
    issue({
      ...finalSale,
      applied: [{ ...finalSale.applied[0], transaction: "BANK-OTHER" }],
    }),
    /Invalid advance/,
  );
  const original = await issue(finalSale);
  assert.equal(original.number, "TEST-000002");
  assert.equal(original.netCents, 2500);
  assert.equal(original.vatCents, 500);
  assert.equal(original.grossCents, 3000);
  assert.equal(original.balanceCents, 1800);
  assert.equal(original.deliveryReview, "pending");
  assert.deepEqual(await issue(finalSale), original);
  await assert.rejects(saveFixture(db, finalSale, "TEST-B"), /Conflicting/);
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
    recordedAt: "2026-02-01T10:00:00Z",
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
  for (const change of [
    { order: "ORDER-WRONG" },
    { buyer: { ...sale.buyer, id: "TEST-WRONG" } },
    { recordedAt: "2026-01-30T12:00:00Z" },
  ]) {
    await assert.rejects(
      issue({ ...adjustment, ...change }),
      /Unknown original/,
    );
  }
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
    { ...cash("BANK-8", 1800, "2026-02-01"), document: original.number },
    {
      ...cash("RETURN-9", 400, "2026-02-04", "refund"),
      document: correction.number,
      reverses: "BANK-8",
    },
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
  const supplied = january.report.entries.find((e) => e.kind === "supply");
  assert.deepEqual(supplied.applied, [
    { transaction: "BANK-7", cents: 1200, advance: a.number },
  ]);
  const [settlement, credit, refund] = february.report.entries;
  assert.equal(settlement.document, original.number);
  assert.equal(credit.original, original.number);
  assert.equal(refund.document, credit.reference);
  assert.equal(refund.reverses, settlement.reference);
  assert.equal(
    january.report.orders[0].closing,
    february.report.orders[0].opening,
  );
  assert.equal(
    february.content,
    month("2026-02", generatedAt, [...docs].reverse(), [...payments].reverse())
      .content,
  );
  const delivery = localDelivery();
  assert.equal(delivery.prepare(request), undefined);
  assert.equal(delivery.prepare(other), undefined);
  for (const doc of [a, original, correction]) {
    const attempt = delivery.prepare(doc);
    assert.deepEqual(JSON.parse(attempt.content), doc);
    assert.equal(delivery.prepare(doc), undefined);
    assert.ok(delivery.record(attempt, "rejected"));
    const retry = delivery.prepare(doc);
    assert.equal(retry.key, attempt.key);
    assert.equal(retry.content, attempt.content);
    assert.equal(delivery.record(attempt, "rejected"), false);
    assert.equal(delivery.prepare(doc), undefined);
    assert.ok(delivery.record(retry, "accepted", "TEST-RECEIPT-" + doc.number));
    assert.equal(delivery.receipt(retry.key), "TEST-RECEIPT-" + doc.number);
    assert.equal(delivery.prepare(doc), undefined);
  }
  assert.equal(
    month("2026-02", generatedAt, docs, payments).content,
    february.content,
  );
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

function issued(number, changes = {}) {
  return { ...calculate({ ...sale, ...changes }), number };
}

const invoice = issued("TEST-000011");
const credit = issued("TEST-000012", {
  event: "credit-101",
  kind: "correction",
  original: invoice.number,
  eventDate: "2026-02-02",
  issueDate: "2026-02-02",
  recordedAt: "2026-02-02T10:00:00Z",
  lines: [
    {
      ...sale.lines[0],
      description: "Partial credit",
      quantity: 1,
      unitCents: -333,
      vatCents: -67,
      discountCents: 0,
    },
  ],
});

test("an explicit UTC cutoff reproduces a close even after a backdated receipt and credit", () => {
  const cutoff = "2026-02-01T00:00:00Z";
  const late = {
    ...cash("BANK-LATE", 3000, "2026-01-31"),
    document: invoice.number,
    recordedAt: "2026-02-01T00:00:00.001Z",
  };
  const close = month("2026-01", cutoff, [invoice], []);
  const rerun = month(
    "2026-01",
    generatedAt,
    [credit, invoice],
    [late],
    cutoff,
  );
  assert.equal(rerun.content, close.content);
  const invalidLateEntry = { ...late, cents: -1 };
  assert.equal(
    month("2026-01", generatedAt, [invoice], [invalidLateEntry], cutoff)
      .content,
    close.content,
  );
  assert.throws(() =>
    month("2026-01", generatedAt, [invoice], [invalidLateEntry]),
  );
  assert.equal(rerun.asOf, close.asOf);
  assert.equal(rerun.generatedAt, generatedAt);
  assert.equal(rerun.report.totals.closing, 3000);
  const updated = month(
    "2026-01",
    generatedAt,
    [invoice],
    [late],
    late.recordedAt,
  );
  assert.equal(updated.report.totals.closing, 0);
  assert.equal(updated.report.orders[0].closing, 0);
  assert.equal(
    updated.report.entries.find((e) => e.kind === "bank").recordedAt,
    late.recordedAt,
  );
  const backdated = { ...credit, recordedAt: "2026-03-01T00:00:00.001Z" };
  const februaryCutoff = "2026-03-01T00:00:00Z";
  const february = month("2026-02", februaryCutoff, [invoice], [late]);
  assert.equal(
    month("2026-02", generatedAt, [invoice, backdated], [late], februaryCutoff)
      .content,
    february.content,
  );
  const restated = month("2026-02", generatedAt, [invoice, backdated], [late]);
  assert.equal(restated.report.totals.opening, updated.report.totals.closing);
  assert.equal(restated.report.totals.closing, -400);
  assert.throws(
    () => month("2026-01", cutoff, [invoice], [late], generatedAt),
    /Cutoff/,
  );
  for (const recordedAt of [
    "2026-02-01",
    "2026-02-01T00:00:00.0001Z",
    "2026-02-01T01:00:00+01:00",
  ])
    assert.throws(() =>
      month("2026-01", generatedAt, [invoice], [{ ...late, recordedAt }]),
    );
});

test("a refund needs a matching credit and receipt and cannot consume either twice", () => {
  const payment = {
    ...cash("BANK-A", 3000, "2026-02-01"),
    document: invoice.number,
  };
  const refund = {
    ...cash("REFUND-A", 400, "2026-02-03", "refund"),
    document: credit.number,
    reverses: payment.transaction,
  };
  const run = (cash, docs = [invoice, credit]) =>
    month("2026-02", generatedAt, docs, cash);
  assert.equal(run([refund, payment, refund]).report.totals.closing, 0);
  assert.throws(
    () => run([{ ...payment, document: undefined }, refund]),
    /Invalid refund allocation/,
  );
  const otherInvoice = issued("TEST-000013", { event: "second-supply" });
  assert.throws(
    () =>
      run(
        [{ ...payment, document: otherInvoice.number }, refund],
        [invoice, otherInvoice, credit],
      ),
    /Invalid refund allocation/,
  );
  assert.equal(
    run([
      payment,
      { ...refund, cents: 100 },
      { ...refund, transaction: "REFUND-B", cents: 300 },
    ]).report.totals.closing,
    0,
  );
  for (const change of [
    { reverses: undefined },
    { document: undefined },
    { reverses: "MISSING" },
    { document: invoice.number },
    { order: "ORDER-WRONG" },
    { date: "2026-02-01" },
    { order: null },
  ])
    assert.throws(
      () => run([payment, { ...refund, ...change }]),
      /Invalid|Unmatched/,
    );
  assert.throws(
    () => run([payment, refund, { ...refund, transaction: "REFUND-B" }]),
    /Excess allocation credit/,
  );
  assert.throws(
    () => run([{ ...payment, cents: 399 }, refund]),
    /Excess allocation refund/,
  );
  assert.throws(
    () => run([payment, { ...payment, transaction: "BANK-B", cents: 1 }]),
    /Excess allocation due/,
  );
  assert.throws(() => run([payment, refund], [credit]), /Unknown original/);
  assert.throws(
    () =>
      run(
        [payment, refund],
        [invoice, { ...credit, buyer: { ...credit.buyer, id: "TEST-WRONG" } }],
      ),
    /Unknown original/,
  );
});

test("full prepayment balances once and keeps the order visible in a zero-net month", () => {
  const payment = cash("BANK-FULL", 3000, "2026-01-15");
  const applied = [{ transaction: payment.transaction, cents: 3000 }];
  const advance = issued("TEST-000010", {
    event: payment.transaction,
    kind: "advance",
    issueDate: payment.date,
    eventDate: payment.date,
    recordedAt: "2026-01-15T10:00:00Z",
    applied,
  });
  const paid = issued(invoice.number, {
    applied: [{ ...applied[0], advance: advance.number }],
  });
  const run = (docs, movements = [payment]) =>
    month("2026-01", generatedAt, docs, movements);
  const january = run([advance, paid]).report;
  assert.equal(january.totals.bank, 3000);
  assert.equal(january.totals.supply, 3000);
  assert.equal(january.totals.closing, 0);
  assert.deepEqual(january.orders[0].documents, [advance.number, paid.number]);
  const refund = {
    ...cash("RETURN-2", 400, "2026-02-05", "refund"),
    document: credit.number,
    reverses: payment.transaction,
  };
  assert.equal(
    month("2026-02", generatedAt, [advance, paid, credit], [refund, payment])
      .report.totals.closing,
    0,
  );
  const partial = issued(invoice.number, {
    applied: [{ ...paid.applied[0], cents: 300 }],
  });
  assert.throws(
    () =>
      month(
        "2026-02",
        generatedAt,
        [advance, partial, credit],
        [refund, payment],
      ),
    /Excess allocation reversal/,
  );
  assert.deepEqual(
    month("2026-02", generatedAt, [advance, paid], [payment]).report.orders,
    [],
  );
  assert.throws(
    () =>
      run([advance, paid, { ...paid, event: "next", number: "TEST-000009" }]),
    /Excess allocation/,
  );
  assert.throws(
    () =>
      run([
        advance,
        paid,
        { ...advance, event: "duplicate", number: "TEST-000008" },
      ]),
    /Excess allocation/,
  );
  assert.throws(
    () => run([advance, paid, { ...paid, number: "TEST-000012" }]),
    /Conflicting/,
  );
  assert.throws(() => run([paid]), /Unknown original/);
});

test("local comparison copies stay pending on timeout and separate acceptance from payment", () => {
  const outbox = localDelivery();
  const attempt = outbox.prepare(invoice);
  assert.equal(outbox.receipt(attempt.key), undefined);
  assert.equal(outbox.prepare(invoice), undefined);
  assert.throws(() => outbox.record(attempt, "accepted"), /evidence/);
  assert.throws(() => outbox.record(attempt, "delivered"), /Unknown/);
  assert.throws(
    () => outbox.prepare({ ...invoice, number: "TEST-000090" }),
    /Changed delivery number/,
  );
  assert.throws(
    () => outbox.prepare({ ...invoice, order: "ORDER-OTHER" }),
    /Changed/,
  );
  assert.throws(
    () => outbox.prepare({ ...invoice, grossCents: 1 }),
    /Inconsistent/,
  );
  assert.throws(
    () => outbox.prepare({ ...invoice, number: "LIVE-42" }),
    /synthetic/,
  );
  assert.throws(
    () =>
      outbox.prepare({
        ...invoice,
        buyer: { ...invoice.buyer, type: "private" },
      }),
    /Inconsistent/,
  );
  assert.ok(outbox.record(attempt, "accepted", "TEST-ACK-101"));
  assert.equal(outbox.record(attempt, "rejected"), false);
  assert.equal(outbox.receipt(attempt.key), "TEST-ACK-101");
  assert.equal(outbox.prepare(invoice), undefined);
  assert.equal(
    month("2026-01", generatedAt, [invoice], []).report.totals.closing,
    3000,
  );
  const publicBuyer = issued("TEST-000014", {
    event: "public",
    buyer: { ...sale.buyer, type: "public" },
  });
  assert.equal(publicBuyer.deliveryReview, "pending");
});
