import { csvFiles } from "../src/shop/accounting/csv.ts";
import { monthly } from "../src/shop/accounting/month.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { issue } from "../src/shop/invoices/ledger.ts";
import {
  refunds,
  prepareRefund,
  discardRefund,
  submitRefund,
} from "../src/shop/refunds/ledger.ts";
import { parseResult, file } from "../src/shop/refunds/bank.ts";
import { reserveFio } from "../src/shop/fio.ts";

const bank = { iban: "SK5983300000000000000001", token: "t".repeat(64) };
const now = Date.parse("2026-03-30T22:15:00Z");
const payee = {
  iban: "AT61 1904 3002 3457 3201",
  beneficiary: "Júlia & Peter",
};
const accepted =
  "<responseImport><result><errorCode>0</errorCode><idInstruction>123</idInstruction><status>ok</status><sums><sum id='EUR'><sumDebet>5.00</sumDebet></sum></sums></result></responseImport>";
async function credit(t) {
  const { db, close } = await startShop();
  t.after(close);
  const email = "test@example.invalid",
    purchase = {
      invoicePolicy: "PX-SK-1",
      terms: {
        version: "b".repeat(64),
        accepted: "2026-01-01T10:00:00Z",
        invoiceDelivery: "pdf-and-paper-v1",
      },
      locale: "sk",
      total: 3000,
      deliveryFee: 150,
      paymentFee: 0,
      checkout: {
        email,
        delivery: "zbox",
        payment: "transfer",
        billing: {
          type: "private",
          name: "Júlia Testová",
          street: "Test 1",
          city: "Prešov",
          zip: "080 01",
          country: "SK",
        },
      },
      lines: [
        {
          perPhoto: true,
          name: { sk: "Foto", en: "Prints" },
          options: { sk: ["Matné"], en: ["Matte"] },
          quantity: 100,
          cents: 2850,
          item: {
            id: "print-a",
            productId: "photos",
            size: { dimensions: [100, 150] },
            files: { items: [{ pieces: 100 }] },
          },
        },
      ],
    };
  await db
    .prepare(
      `INSERT INTO "order"(id,reference,snapshot,total,email,created,paid,settledBy,settledAt,settledCents)
  VALUES('1','0000000001',?,3000,?,'2026-03-28T10:00:00Z',1,'staff','2026-03-29T11:00:00Z',3000)`,
    )
    .bind(JSON.stringify(purchase), email)
    .run();
  const doc = (cmd) => issue(db, "1", cmd, "staff", now);
  const first = await doc({ kind: "advance" });
  const supply = await doc({ kind: "supply", supplyDate: "2026-03-30" });
  const reduce = (previous, total) =>
    doc({
      kind: "correction",
      originalId: supply.id,
      previousId: previous.id,
      total,
      allocation: {
        version: 1,
        products: [
          {
            itemId: "print-a",
            productId: "photos",
            cents:
              (previous.snapshot.original?.revisedCents ??
                previous.grossCents) - total,
          },
        ],
        deliveryCents: 0,
        paymentCents: 0,
      },
      reason: "Price reduction",
    });
  const correction = await reduce(supply, 2500);
  const prep = (input = payee, id = correction.id) =>
    prepareRefund(db, "1", id, "admin", input, bank);
  const state = async () => (await refunds(db, "1"))[0];
  const fresh = () =>
    db
      .prepare(
        "INSERT INTO bankSync(source,cursor,lastSync) VALUES ('fio:complete','ok',?)",
      )
      .bind(new Date(now).toISOString())
      .run();
  return { db, first, supply, correction, reduce, prep, state, fresh };
}

test("A signed-off payment and issued reduction set the refund ceiling even on retries and later credits", async (t) => {
  const { db, first, supply, correction, reduce, prep, state, fresh } =
    await credit(t);
  for (const input of [
    { iban: "AT611904300234573202" },
    { beneficiary: "<new>" },
    { beneficiary: " " },
    { cents: 10000 },
  ]) {
    assert.equal(await prep({ ...payee, ...input }), false);
  }
  for (const id of [first.id, supply.id, "other"])
    assert.equal(await prep(payee, id), false);
  assert.equal(
    await prepareRefund(db, "2", correction.id, "staff", payee, bank),
    false,
  );
  assert.equal(await prep(), true);
  const old = await state();
  assert.equal(old.cents, 500);
  assert.equal(await discardRefund(db, "1", old.id, "staff"), true);
  assert.deepEqual((await Promise.all([prep(), prep()])).sort(), [false, true]);
  const { id } = await state();
  assert.notEqual(old.id, id);
  const later = await reduce(correction, 2400);
  assert.equal(await prep(payee, later.id), true);
  assert.deepEqual(
    (await refunds(db, "1")).map((r) => r.cents),
    [500, 100],
  );
  let sent = 0;
  const submit = (key = id, ts = now) =>
    submitRefund(db, "1", key, "admin", bank, ts, async (url, args) => {
      sent++;
      assert.equal(url, "https://fioapi.fio.cz/v1/rest/import/");
      assert.equal(args.method, "POST");
      assert.equal(args.redirect, "manual");
      assert.equal(args.body.get("token"), bank.token);
      assert.equal(args.body.get("type"), "xml");
      const xml = await args.body.get("file").text();
      assert.match(xml, /<benefName>Júlia &amp; Peter<\/benefName>/);
      assert.match(xml, /<accountTo>AT611904300234573201<\/accountTo>/);
      assert.match(xml, /<amount>5.00<\/amount>/);
      assert.match(xml, /<date>2026-03-31<\/date>/);
      assert.ok(xml.includes(correction.number));
      assert.ok(!xml.includes(bank.token));
      return new Response(accepted);
    });
  assert.equal(await submit(), "invalid");
  await fresh();
  assert.equal(await submit(old.id), "invalid");
  await reserveFio(db, now - 30000);
  assert.equal(await submit(), "busy");
  assert.equal(sent, 0);
  const results = await Promise.all([
    submit(id, now + 2000),
    submit(id, now + 2000),
  ]);
  assert.ok(results.includes("pending"));
  assert.equal(await submit(id, now + 70000), "invalid");
  assert.equal(sent, 1);
  assert.equal(await discardRefund(db, "1", id, "staff"), false);
  assert.equal((await state()).instruction, "123");
  assert.equal((await state()).iban, null);
  assert.equal(
    await db.prepare('SELECT settledCents FROM "order"').first("settledCents"),
    3000,
  );
});

test("An uncertain response locks the credit and an unverified or reduced payment cannot fund it", async (t) => {
  const { db, prep, state, fresh } = await credit(t);
  await fresh();
  await db.prepare('UPDATE "order" SET paid=0').run();
  assert.equal(await prep(), false);
  await db.prepare('UPDATE "order" SET paid=1,settledCents=2600').run();
  assert.equal(await prep(), true);
  const { id, cents } = await state();
  assert.equal(cents, 100);
  await db.prepare('UPDATE "order" SET settledCents=2500').run();
  let count = 0;
  const post = () =>
    submitRefund(db, "1", id, "staff", bank, now, async () => {
      count++;
      throw Error("lost response");
    });
  assert.equal(await post(), "invalid");
  assert.equal(count, 0);
  await db.prepare('UPDATE "order" SET settledCents=2600').run();
  assert.equal(await post(), "review");
  assert.equal(await post(), "invalid");
  assert.equal(count, 1);
  assert.equal(await prep(), false);
  assert.equal((await state()).status, "review");
});

test("Ambiguous import results, mismatched totals, duplicate batches, warnings and malformed XML require review", () => {
  assert.equal(parseResult(accepted, 500), "123");
  assert.throws(() => parseResult(accepted, 450));
  for (const xml of [
    accepted.replace("ok", "warning"),
    accepted.replace(">0<", ">2<"),
    accepted.replace("EUR", "CZK"),
    accepted.replace("</result>", "<idInstruction>23</idInstruction></result>"),
    accepted.replace("123", ""),
    accepted.slice(0, -4),
    "<!DOCTYPE x>" + accepted,
    "<html/>",
  ])
    assert.throws(() => parseResult(xml, 500));
  assert.throws(() =>
    file(bank.iban, { ...payee, cents: 0, reference: "1", number: "1" }, now),
  );
});

test("Only a booked outgoing transfer with the same credit, IBAN, amount and order clears a draft", async (t) => {
  const { syncFio } = await import("../src/shop/fio.ts");
  const { db, prep, fresh, state, correction } = await credit(t);
  await fresh();
  await prep();
  const draft = await state();
  await submitRefund(
    db,
    "1",
    draft.id,
    "admin",
    bank,
    now,
    async () => new Response(accepted),
  );
  await db
    .prepare(
      "INSERT INTO bankSync(source,cursor,lastSync) VALUES ('fio:verified','ok',?)",
    )
    .bind(new Date(now).toISOString())
    .run();
  const env = {
    DB: db,
    PIXEA_ENVIRONMENT: "production",
    PIXEA_FIO_MODE: "match",
    PIXEA_IBAN: bank.iban,
    PIXEA_FIO_TOKEN: bank.token,
  };
  const book = async (n, iban) => {
    const transaction = [
      {
        column22: { value: n },
        column0: { value: "2026-03-31+0200" },
        column1: { value: -5 },
        column2: { value: iban },
        column5: { value: 1 },
        column14: { value: "EUR" },
        column25: { value: "Pixea " + correction.number },
      },
    ];
    assert.equal(
      await syncFio(env, now + n * 3600000, async () =>
        Response.json({
          accountStatement: {
            info: { iban: bank.iban, currency: "EUR" },
            transactionList: { transaction },
          },
        }),
      ),
      "synced",
    );
  };
  await book(2, "DE89370400440532013000");
  assert.equal((await state()).status, "pending");
  await book(3, "AT611904300234573201");
  assert.equal((await state()).status, "settled");
  assert.equal(
    await db.prepare("SELECT settledId FROM refundDraft").first("settledId"),
    "fio:3",
  );
  assert.equal(
    await db
      .prepare("SELECT count(*) n FROM bankMovement WHERE reason='refund'")
      .first("n"),
    1,
  );
  assert.equal(
    await db
      .prepare("SELECT count(*) n FROM bankMovement WHERE reviewed IS NULL")
      .first("n"),
    1,
  );

  await db
    .prepare(
      `INSERT INTO invoiceDelivery(invoiceId,idempotencyKey,sender,receiver,payload,checksum,state,providerId,messageId,report)
   VALUES (?,'key','seller','buyer','private invoice payload',?,'pending','document1','peppol1',?)`,
    )
    .bind(
      correction.id,
      "f".repeat(64),
      JSON.stringify({
        state: "reported",
        outcome: "rejected",
        tddMessageId: "report1",
        c5ResponseCode: "RE",
      }),
    )
    .run();
  const edition = await monthly(db, "2026-03", now);
  const { report } = edition;
  assert.match(
    new TextDecoder().decode(csvFiles(edition)["doklady.csv"]),
    /"document1";"peppol1";"pending";"reported";"report1";"rejected";"RE"/,
  );
  const routed = report.entries.find((e) => e.id === correction.id);
  assert.deepEqual(routed.routing, {
    providerId: "document1",
    messageId: "peppol1",
    state: "pending",
    reporting: "reported",
    outcome: "rejected",
    tddId: "report1",
    response: "RE",
  });
  assert.doesNotMatch(JSON.stringify(report), /private invoice payload/);
  assert.deepEqual(report.totals, {
    opening: 0,
    advance: 3000,
    supply: 3000,
    correction: -500,
    transfer: 3000,
    collection: 0,
    refund: 500,
    closing: 0,
  });
  const paidSupply = report.entries.find((e) => e.kind === "supply");
  assert.equal(paidSupply.net, 0);
  assert.equal(paidSupply.vat, 0);
  assert.equal(paidSupply.advance, 3000);
  assert.equal(report.exceptions.length, 1);
  assert.equal(report.exceptions[0].reference, "fio:2");
  const refund = report.entries.find((e) => e.kind === "refund");
  assert.equal(refund.related, correction.number);
  assert.equal(
    refund.payment,
    report.entries.find((e) => e.kind === "transfer").reference,
  );
  assert.equal(refund.reference, "fio:3");
});
