import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { importBooked } from "../src/shop/transfers.ts";
import {
  documents,
  issue,
  reconcileAdvances,
  resendInvoice,
} from "../src/shop/invoices/ledger.ts";
import { enabled } from "../src/shop/invoices/ledger.ts";

const now = Date.parse("2026-01-03T11:00:00Z");
const staff = "test-staff";
const supply = { kind: "supply", supplyDate: "2026-01-03" };
const email = "test@example.invalid";
const buyer = {
  type: "private",
  name: "Júlia Testová",
  street: "Skúšobná 3",
  city: "Prešov",
  zip: "080 01",
  country: "SK",
};
const purchase = {
  locale: "sk",
  checkout: { email, delivery: "zbox", payment: "transfer", billing: buyer },
  total: 3000,
  deliveryFee: 150,
  paymentFee: 0,
  lines: [
    {
      perPhoto: true,
      name: { sk: "Fotografie", en: "Prints" },
      options: { sk: ["Matné"], en: ["Matte"] },
      quantity: 100,
      cents: 2850,
      beforeReward: 3000,
      item: {
        size: { dimensions: [100, 150] },
        files: {
          items: [{ pieces: 100, name: "secret.jpg", s3Key: "private-key" }],
        },
      },
    },
  ],
};

async function insert(db, id, snapshot = purchase) {
  await db
    .prepare(
      `INSERT INTO "order" (id,reference,snapshot,total,email,created) VALUES(?,?,?,?,?,'2026-01-01T10:00:00Z')`,
    )
    .bind(
      id,
      id.padStart(10, "0"),
      JSON.stringify(snapshot),
      snapshot.total,
      email,
    )
    .run();
}

test("supply numbers are consecutive by Bratislava year, even through failed batches and conflicting retries", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  for (const id of ["1", "2", "3", "4"]) await insert(db, id);
  const issueSupply = (id, date = now) => issue(db, id, supply, staff, date);
  await assert.rejects(
    issue(db, "1", { ...supply, supplyDate: "2027-01-03" }, staff, now),
  );
  await db
    .prepare(
      "CREATE TRIGGER reject_notice BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT, 'rejected'); END",
    )
    .run();
  await assert.rejects(issueSupply("1"));
  assert.deepEqual(await documents(db, "1"), []);
  await db.prepare("DROP TRIGGER reject_notice").run();
  const [a, b, retry] = await Promise.all([
    issueSupply("1"),
    issueSupply("2"),
    issueSupply("1"),
  ]);
  assert.deepEqual(a, retry);
  assert.deepEqual([a.number, b.number].sort(), [
    "PX-F-2026-000001",
    "PX-F-2026-000002",
  ]);
  assert.equal(
    (await issueSupply("3", Date.parse("2026-12-31T22:59:59Z"))).number,
    "PX-F-2026-000003",
  );
  assert.equal(
    (await issueSupply("4", Date.parse("2026-12-31T23:00:00Z"))).number,
    "PX-F-2027-000001",
  );
  await assert.rejects(
    issue(db, "1", { ...supply, supplyDate: "2026-01-02" }, staff, now),
  );
  assert.equal(await db.prepare("SELECT count(*) n FROM outbox").first("n"), 4);
  assert.equal(await resendInvoice(db, "1", a.id, "nonce"), true);
  assert.equal(await resendInvoice(db, "1", a.id, "nonce"), false);
  assert.equal(await resendInvoice(db, "2", a.id, "other"), false);
  assert.equal((await documents(db, "1")).length, 1);
});

test("a confirmed Fio advance funds a single supply, credit notes do not settle the order", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  await insert(db, "1");
  await insert(db, "2");
  const booked = {
    source: "fio",
    after: "",
    cursor: "1",
    movements: [
      {
        id: "tx1",
        reference: "1",
        cents: 3000,
        currency: "EUR",
        booked: "2026-01-02T10:00:00Z",
      },
    ],
  };
  assert.equal(await importBooked(db, booked), true);
  assert.equal(await importBooked(db, booked), false);
  assert.deepEqual(await reconcileAdvances(db, { now }), {
    issued: 1,
    failed: 0,
  });
  assert.deepEqual(await reconcileAdvances(db, { now }), {
    issued: 0,
    failed: 0,
  });
  const [first] = await documents(db, "1");
  assert.equal(first.number, "PX-Z-2026-000001");
  assert.equal(first.balanceCents, 0);
  assert.equal(first.event, "payment:fio:tx1");
  const row = () =>
    db.prepare('SELECT * FROM "order" WHERE id=?').bind("1").first();
  const paid = await row();
  const final = await issue(db, "1", supply, staff, now);
  assert.equal(final.balanceCents, 0);
  assert.equal(final.appliedCents, 3000);
  assert.equal(final.vatCents, 561);
  assert.equal(final.snapshot.advance.number, first.number);
  assert.equal(final.snapshot.lines[0].discountCents, 150);
  assert.doesNotMatch(JSON.stringify(final), /private-key|secret.jpg/);
  const correction = {
    kind: "correction",
    originalId: final.id,
    previousId: final.id,
    total: 2600,
    reason: "Vrátená časť objednávky",
  };
  await assert.rejects(issue(db, "2", correction, staff, now));
  await assert.rejects(
    issue(db, "1", { ...correction, total: 3100 }, staff, now),
  );
  const credit = await issue(db, "1", correction, staff, now);
  assert.equal(credit.number, "PX-D-2026-000001");
  assert.equal(credit.originalId, final.id);
  assert.equal(credit.grossCents, -400);
  assert.equal(credit.vatCents + final.vatCents, 486);
  assert.deepEqual(await issue(db, "1", correction, staff, now), credit);
  await assert.rejects(
    issue(db, "1", { ...correction, total: 2500 }, staff, now),
  );
  assert.deepEqual(await row(), paid);
  await db
    .prepare(
      `UPDATE "order" SET snapshot=json_set(snapshot,'$.checkout.billing.name','Iný kupujúci') WHERE id='1'`,
    )
    .run();
  await assert.rejects(
    issue(
      db,
      "1",
      { ...correction, previousId: credit.id, total: 2400 },
      staff,
      now,
    ),
  );
  assert.deepEqual((await documents(db, "1"))[1], final);
});

test("partial advance and collection stay separate from the supply date and paid amount", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  await insert(db, "1");
  await insert(db, "2", {
    ...purchase,
    total: 3120,
    paymentFee: 120,
    checkout: { ...purchase.checkout, payment: "collection" },
  });
  await db
    .prepare(
      `UPDATE "order" SET paid=1,settledBy='local',settledAt='2026-01-02T11:00:00Z',settledCents=1200 WHERE id='1'`,
    )
    .run();
  await assert.rejects(issue(db, "1", supply, staff, now));
  await reconcileAdvances(db, { now });
  const a = await issue(db, "1", supply, staff, now);
  assert.equal(a.appliedCents, 1200);
  assert.equal(a.balanceCents, 1800);
  const b = await issue(db, "2", supply, staff, now);
  assert.equal(b.balanceCents, 3120);
  assert.equal(b.appliedCents, 0);
  await db
    .prepare(
      `UPDATE "order" SET paid=1,settledBy='local',settledAt='2026-01-04T11:00:00Z',settledCents=3120 WHERE id='2'`,
    )
    .run();
  assert.deepEqual(await reconcileAdvances(db, { now: now + 86400000 }), {
    issued: 0,
    failed: 0,
  });
  assert.deepEqual(await documents(db, "2"), [b]);
  assert.equal(
    enabled({ PIXEA_ENVIRONMENT: "preview", PIXEA_INVOICES: "1" }),
    false,
  );
  assert.equal(enabled({ PIXEA_ENVIRONMENT: "production" }), false);
});
