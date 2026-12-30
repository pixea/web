import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { importBooked } from "../src/shop/transfers.ts";
import {
  documents,
  enabled,
  issue,
  reconcileAdvances,
  resendInvoice,
} from "../src/shop/invoices/ledger.ts";
import { readFile } from "node:fs/promises";
import { remaining } from "../src/shop/invoices/allocation.ts";
import { renderInvoice } from "../src/shop/invoices/pdf.ts";
import { notifyInvoices } from "../src/shop/invoices/notice.ts";
import { defaults, saveShop } from "../src/lib/shop-details.ts";
import { shippingQuote } from "../src/shop/delivery.ts";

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
  invoicePolicy: "PX-SK-1",
  terms: {
    version: "b".repeat(64),
    accepted: "2026-01-01T10:00:00Z",
    invoiceDelivery: "pdf-and-paper-v1",
  },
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
        id: "print-a",
        productId: "photos",
        size: { dimensions: [100, 150] },
        files: {
          items: [{ pieces: 100, name: "secret.jpg", s3Key: "private-key" }],
        },
      },
    },
  ],
};

const product = (cents, itemId = "print-a", productId = "photos") => ({
  itemId,
  productId,
  cents,
});
const split = (products, deliveryCents = 0, paymentCents = 0) => ({
  version: 1,
  products,
  deliveryCents,
  paymentCents,
});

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
    allocation: split([product(400)]),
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
      {
        ...correction,
        previousId: credit.id,
        total: 2400,
        allocation: split([product(200)]),
      },
      staff,
      now,
    ),
  );
  assert.deepEqual((await documents(db, "1"))[1], final);

  // The company moves. New documents say so, issued ones stay as they were,
  // and an older order can still be corrected.
  await db
    .prepare(
      `UPDATE "order" SET snapshot=json_set(snapshot,'$.checkout.billing.name',?) WHERE id='1'`,
    )
    .bind(buyer.name)
    .run();
  const seller = { ...defaults.seller, street: "Nová 5" };
  await db.prepare("INSERT INTO user(id) VALUES(?)").bind(staff).run();
  assert.equal(await saveShop(db, { ...defaults, seller }, 0, staff), true);
  const later = await issue(
    db,
    "1",
    {
      ...correction,
      previousId: credit.id,
      total: 2400,
      allocation: split([product(200)]),
    },
    staff,
    now,
  );
  assert.equal(later.snapshot.seller.street, "Nová 5");
  assert.equal(later.number, "PX-D-2026-000002");
  assert.deepEqual((await documents(db, "1"))[1], final);
  assert.equal(final.snapshot.seller.street, defaults.seller.street);
  // Another company can't take over its invoices.
  const other = { ...seller, companyId: "00000019" };
  assert.equal(
    await saveShop(db, { ...defaults, seller: other }, 1, staff),
    false,
  );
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

test("failed assets and PDF retries reuse the issued snapshot and number", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  await insert(db, "7", {
    ...purchase,
    locale: "en",
    checkout: {
      ...purchase.checkout,
      billing: {
        ...buyer,
        type: "business",
        companyId: "00000000",
        taxId: "0000000000",
      },
    },
  });
  const doc = await issue(db, "7", supply, staff, now);
  assert.equal(doc.snapshot.structuredDelivery, "review");
  await assert.rejects(
    renderInvoice(doc, async () => {
      throw Error("Missing font");
    }),
  );
  const render = async () =>
    renderInvoice(
      (await documents(db, "7"))[0],
      (file) => readFile("public" + file),
      true,
    );
  const bytes = await render();
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), "%PDF-");
  await db
    .prepare(
      `UPDATE "order" SET snapshot=json_set(snapshot,'$.checkout.billing.name','New name') WHERE id='7'`,
    )
    .run();
  assert.deepEqual(await render(), bytes);
  assert.deepEqual(await documents(db, "7"), [doc]);
  await assert.rejects(
    renderInvoice({ ...doc, grossCents: 1000 }, (file) =>
      readFile("public" + file),
    ),
  );
});

test("notification retries use the same provider key and never release unrelated pending mail", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  await insert(db, "5");
  await db
    .prepare(
      `INSERT INTO outbox(id,orderId,staff,status,revision) VALUES ('other','5',0,'new',0)`,
    )
    .run();
  await issue(db, "5", supply, staff, now);
  const calls = [];
  const deliver = () =>
    notifyInvoices(db, "https://shop.example.invalid", async (payload, key) => {
      calls.push({ payload, key });
      if (calls.length === 1) throw Error("Provider unavailable");
      return { data: { id: "local" }, error: null };
    });
  await deliver();
  assert.equal(calls.length, 0);
  await db.prepare(`UPDATE outbox SET sent='sent' WHERE id='other'`).run();
  await deliver();
  await deliver();
  await deliver();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], calls[1]);
  assert.match(calls[0].key, /^invoice-/);
  assert.equal(calls[0].payload.to, email);
  assert.match(calls[0].payload.text, /PX-F-2026-000001/);
  assert.match(calls[0].payload.text, /0917 689 801/);
  assert.match(calls[0].payload.text, /#documents/);
  assert.doesNotMatch(
    calls[0].payload.html,
    /secret.jpg|Júlia|SK2020015547|IBAN/,
  );
});

test("billing is required only when enabled and private orders never retain company IDs", () => {
  const config = { courier: { fee: 100, collection: 0 }, billing: true };
  const details = {
    email,
    phone: "+421 900 000 000",
    delivery: "courier",
    payment: "collection",
    address: { street: buyer.street, city: buyer.city, zip: buyer.zip },
  };
  assert.equal(shippingQuote(config, details), undefined);
  assert.equal(
    shippingQuote(config, {
      ...details,
      billing: { ...buyer, type: "business" },
    }),
    undefined,
  );
  assert.equal(
    shippingQuote(config, { ...details, billing: { ...buyer, country: "AT" } }),
    undefined,
  );
  assert.deepEqual(
    shippingQuote(config, {
      ...details,
      billing: { ...buyer, taxId: "123extra" },
    }).checkout.billing,
    buyer,
  );
  assert.equal(
    shippingQuote(
      { ...config, billing: false },
      { ...details, billing: buyer },
    ),
    undefined,
  );
  assert.equal(
    shippingQuote({ ...config, billing: false }, details).checkout.billing,
    undefined,
  );
});

test("neither historical orders nor unprintable or unsupported purchases can consume a number", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  await insert(db, "1", { ...purchase, invoicePolicy: undefined });
  await insert(db, "2", {
    ...purchase,
    lines: [{ ...purchase.lines[0], perPhoto: false }],
  });
  await insert(db, "3", {
    ...purchase,
    checkout: { ...purchase.checkout, billing: { ...buyer, name: "𓆉" } },
  });
  await db
    .prepare(
      `UPDATE "order" SET paid=1,settledBy='local',settledAt='2026-01-02T11:00:00Z',settledCents=3000`,
    )
    .run();
  assert.deepEqual(await reconcileAdvances(db, { now }), {
    issued: 0,
    failed: 2,
  });
  for (const id of ["1", "2", "3"]) {
    await assert.rejects(issue(db, id, { kind: "advance" }, staff, now));
    assert.deepEqual(await documents(db, id), []);
  }
  await insert(db, "4");
  await assert.rejects(issue(db, "4", supply, staff, now, 1));
  assert.equal(
    (await issue(db, "4", supply, staff, now, 0)).number,
    "PX-F-2026-000001",
  );
});

test("an unpaid correction blocks stale bank instructions and sends incoming money to manual review", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  await insert(db, "4");
  await db
    .prepare(
      `INSERT INTO outbox(id,orderId,staff,status,revision) VALUES ('confirmation','4',0,'new',0)`,
    )
    .run();
  const original = await issue(db, "4", supply, staff, now);
  const correction = {
    kind: "correction",
    originalId: original.id,
    previousId: original.id,
    total: 2800,
    allocation: split([product(200)]),
    reason: "Oprava ceny",
  };
  await assert.rejects(issue(db, "4", correction, staff, now));
  await db
    .prepare(`UPDATE outbox SET sent='sent' WHERE id='confirmation'`)
    .run();
  const credit = await issue(db, "4", correction, staff, now);
  assert.equal(credit.grossCents, -200);
  assert.equal(
    await importBooked(db, {
      source: "fio",
      after: "",
      cursor: "later",
      movements: [
        {
          id: "tx",
          reference: "4",
          cents: 3000,
          currency: "EUR",
          booked: "2026-01-04T11:00:00Z",
        },
      ],
    }),
    true,
  );
  assert.equal(
    await db.prepare("SELECT reason FROM bankMovement").first("reason"),
    "changed",
  );
  assert.equal(await db.prepare('SELECT paid FROM "order"').first("paid"), 0);
  assert.deepEqual(await documents(db, "4"), [original, credit]);
});

test("only production processes eligible advances, and a changed recipient cannot receive an old invoice", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  await insert(db, "9");
  await db
    .prepare(
      `UPDATE "order" SET paid=1,settledBy='local',settledAt='2026-01-02T11:00:00Z',settledCents=3000`,
    )
    .run();
  const { runInvoices } = await import("../src/shop/invoices/run.ts");
  await runInvoices({
    DB: db,
    PIXEA_ENVIRONMENT: "preview",
    PIXEA_INVOICES: "1",
  });
  await runInvoices({ DB: db, PIXEA_ENVIRONMENT: "production" });
  assert.deepEqual(await documents(db, "9"), []);
  await runInvoices({
    DB: db,
    PIXEA_ENVIRONMENT: "production",
    PIXEA_INVOICES: "1",
  });
  const [advance] = await documents(db, "9");
  assert.equal(advance.kind, "advance");
  await db
    .prepare(
      `UPDATE "order" SET email='other@example.invalid',snapshot=json_set(snapshot,'$.checkout.email','other@example.invalid')`,
    )
    .run();
  assert.equal(await resendInvoice(db, "9", advance.id, "new"), false);
  let notices = 0;
  await notifyInvoices(db, "https://shop.example.invalid", async () => {
    notices++;
    return { data: { id: "local" }, error: null };
  });
  assert.equal(notices, 0);
  assert.deepEqual(await documents(db, "9"), [advance]);
});

test("the v1 reference still produces the original bytes with the original assets", async () => {
  const prior = JSON.parse(
    await readFile("tests/accounting/invoice-v1.json", "utf8"),
  );
  const bytes = await renderInvoice(
    prior,
    (file) => readFile("public" + file),
    true,
  );
  assert.deepEqual(
    Buffer.from(bytes),
    await readFile("tests/accounting/invoice-v1.pdf"),
  );
});

test("brief and multi-page invoices keep price, order details, agreed delivery and retention data intact", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const { PDFDocument } = await import("pdf-lib");
  const count = 82;
  const snapshot = {
    ...purchase,
    lines: Array.from({ length: count }, (_, index) => ({
      ...purchase.lines[0],
      item: { ...purchase.lines[0].item, id: "print-" + index },
      name: { sk: "Fotografie " + (index + 1), en: "Photos " + (index + 1) },
    })),
    total: count * 2850 + 150,
  };
  await insert(db, "1", snapshot);
  await db
    .prepare(
      `UPDATE "order" SET paid=1,settledBy='local',settledAt='2026-01-02T11:00:00Z',settledCents=1200`,
    )
    .run();
  const advance = await issue(db, "1", { kind: "advance" }, staff, now);
  const final = await issue(db, "1", supply, staff, now);
  assert.equal(advance.snapshot.orderLines.length, count + 1);
  assert.equal(advance.snapshot.orderLines[81].quantity, 100);
  assert.match(advance.snapshot.orderLines[81].label, /100 × 150 mm/);
  const credit = await issue(
    db,
    "1",
    {
      kind: "correction",
      originalId: final.id,
      previousId: final.id,
      total: snapshot.total - count,
      reason: "Úprava ceny fotografií",
      allocation: split(snapshot.lines.map((line) => product(1, line.item.id))),
    },
    staff,
    now,
  );
  for (const doc of [advance, final, credit]) {
    assert.equal(doc.snapshot.version, doc.kind === "correction" ? 3 : 2);
    assert.equal(doc.snapshot.archiveThrough, "2036-12-31");
    assert.deepEqual(doc.snapshot.agreement, purchase.terms);
    assert.match(
      doc.snapshot.seller.register,
      /oddiel Sro, vložka č. 14342\/P/,
    );
    const bytes = await renderInvoice(
      doc,
      (file) => readFile("public" + file),
      true,
    );
    const pdf = await PDFDocument.load(bytes);
    assert.ok(pdf.getPageCount() >= 3);
    if (process.env.INVOICE_SHOTS) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(
        process.env.INVOICE_SHOTS + "/long-" + doc.kind + ".pdf",
        bytes,
      );
    }
  }
});

test("the 2027 Bratislava cutoff holds business advances, supply and credits for structured delivery", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const business = {
    ...purchase,
    checkout: {
      ...purchase.checkout,
      billing: {
        ...buyer,
        type: "business",
        companyId: "00000000",
        taxId: "0000000000",
      },
    },
  };
  for (const id of ["1", "2", "3"]) await insert(db, id, business);
  await insert(db, "4", {
    ...purchase,
    terms: { ...purchase.terms, invoiceDelivery: undefined },
  });
  const before = Date.parse("2026-12-31T22:59:59Z");
  const after = before + 1000;
  const issued = await issue(db, "1", supply, staff, before);
  assert.equal(issued.number, "PX-F-2026-000001");
  await db
    .prepare(
      `UPDATE "order" SET paid=1,settledBy='local',settledAt='2026-12-31T22:10:00Z',settledCents=3000 WHERE id IN ('2','4')`,
    )
    .run();
  await assert.rejects(issue(db, "4", { kind: "advance" }, staff, before));
  await assert.rejects(issue(db, "2", { kind: "advance" }, staff, after));
  await assert.rejects(issue(db, "3", supply, staff, after));
  await assert.rejects(
    issue(
      db,
      "1",
      {
        kind: "correction",
        originalId: issued.id,
        previousId: issued.id,
        total: 2800,
        allocation: split([product(200)]),
        reason: "Oprava ceny",
      },
      staff,
      after,
    ),
  );
  assert.deepEqual(await reconcileAdvances(db, { now: after }), {
    issued: 0,
    failed: 0,
  });
  assert.equal(
    await db.prepare("SELECT count(*) n FROM invoice").first("n"),
    1,
  );
  assert.deepEqual(await documents(db, "1"), [issued]);
});

test("credits split exact discounted line amounts, delivery and payment fees without reopening older balances", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const a = purchase.lines[0];
  const b = {
    ...a,
    item: { ...a.item, id: "print-b" },
    cents: 1000,
    beforeReward: 1100,
  };
  const mixed = {
    ...purchase,
    checkout: { ...purchase.checkout, payment: "collection" },
    lines: [a, b],
    paymentFee: 120,
    total: 4120,
  };
  await insert(db, "1", mixed);
  const original = await issue(db, "1", supply, staff, now);
  const request = {
    kind: "correction",
    originalId: original.id,
    previousId: original.id,
    total: 2720,
    reason: "Úprava cien",
    allocation: split([product(200), product(1000, "print-b")], 100, 100),
  };
  const credit = (command) => issue(db, "1", command, staff, now);
  for (const allocation of [
    undefined,
    split([product(1399)]),
    split([product(1401)]),
    split([product(700), product(700)]),
    split([product(1400, "print-b")]),
    split([product(1400, "wrong")]),
    split([product(1400, "print-a", "elsewhere")]),
    split([product(1249)], 151),
    split([product(1279)], 0, 121),
    split([product(1400)], 1, -1),
    split([product(1399.5)], 0.5),
  ])
    await assert.rejects(credit({ ...request, allocation }));
  const [first, retry] = await Promise.all([credit(request), credit(request)]);
  assert.deepEqual(first, retry);
  assert.deepEqual(first.snapshot.allocation, request.allocation);
  assert.deepEqual(
    first.snapshot.lines.map((row) => row.grossCents),
    [-200, -1000, -100, -100],
  );
  assert.match(first.snapshot.lines[0].label, /^1\. Fotografie/);
  assert.match(first.snapshot.lines[1].label, /^2\. Fotografie/);
  assert.equal(first.snapshot.lines[2].label, "Doprava");
  assert.equal(first.snapshot.lines[3].label, "Dobierka");
  await assert.rejects(
    credit({ ...request, allocation: split([product(1400)]) }),
  );
  for (const allocation of [
    split([product(1, "print-b")]),
    split([], 51),
    split([], 0, 21),
    split([product(2651)]),
  ]) {
    const reduction =
      allocation.deliveryCents +
      allocation.paymentCents +
      (allocation.products[0]?.cents ?? 0);
    await assert.rejects(
      credit({
        ...request,
        previousId: first.id,
        total: 2720 - reduction,
        allocation,
      }),
    );
  }
  const last = await credit({
    ...request,
    previousId: first.id,
    total: 0,
    allocation: split([product(2650)], 50, 20),
  });
  assert.equal(last.snapshot.original.revisedCents, 0);
  assert.equal(first.vatCents + last.vatCents + original.vatCents, 0);
  await assert.rejects(credit(request));
  assert.deepEqual(await documents(db, "1"), [original, first, last]);
  assert.equal(await db.prepare("SELECT count(*) n FROM outbox").first("n"), 3);
});

test("legacy unallocated credits keep the original PDF and block further automatic splits", async (t) => {
  const doc = JSON.parse(
    await readFile("tests/accounting/credit-v2.json", "utf8"),
  );
  const bytes = await renderInvoice(
    doc,
    (file) => readFile("public" + file),
    true,
  );
  assert.deepEqual(
    Buffer.from(bytes),
    await readFile("docs/ux/review/09/issued/correction-sk.pdf"),
  );
  const { db, close } = await startShop();
  t.after(close);
  await insert(db, "1");
  const original = await issue(db, "1", supply, staff, now);
  const request = {
    kind: "correction",
    originalId: original.id,
    previousId: original.id,
    total: 2600,
    reason: "Oprava ceny",
    allocation: split([product(400)]),
  };
  const first = await issue(db, "1", request, staff, now);
  const legacy = { ...first, snapshot: doc.snapshot };
  assert.throws(() => remaining(purchase, original, [original, legacy]));
});
