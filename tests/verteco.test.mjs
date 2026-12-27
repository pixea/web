import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { issue, documents } from "../src/shop/invoices/ledger.ts";
import { provider, checksum } from "../src/shop/verteco/client.ts";
import {
  deliveries,
  dispatch,
  checkDelivery,
  reconcileDeliveries,
} from "../src/shop/verteco/queue.ts";
import { ubl } from "../src/shop/verteco/ubl.ts";
import {
  examples,
  now,
  snapshot,
  supply,
  credit,
  testBank,
} from "./accounting/structured.mjs";
import { env, network, insert } from "./accounting/verteco.mjs";

const advance = { kind: "advance" };

test("UBL 2.1 matches the payment tax document, net final supply and itemized credit", () => {
  const [initial, final, correction] = examples();
  const a = ubl(initial).payload;
  const b = ubl(final, testBank).payload;
  const c = ubl(correction).payload;
  assert.match(a, /InvoiceTypeCode>388</);
  assert.match(a, /100 × Fotografie/);
  assert.match(a, /PrepaidAmount currencyID="EUR">12\.00</);
  assert.match(a, /PayableAmount currencyID="EUR">0\.00</);
  assert.match(a, /Test &lt;A&gt; &amp; B/);
  assert.match(b, /InvoiceTypeCode>380</);
  assert.match(b, /InvoicedQuantity unitCode="C62">100</);
  assert.match(b, /AllowanceChargeReasonCode>95</);
  assert.match(b, /Amount currencyID="EUR">1\.22</);
  assert.match(b, /InvoicedQuantity unitCode="C62">-1</);
  assert.ok(b.includes(initial.number));
  assert.match(b, /DocumentTypeCode>130</);
  assert.match(b, /PaymentID>0000000001</);
  assert.doesNotMatch(b, /PrepaidAmount|@example\.invalid|secret\.jpg/);
  assert.match(b, /TaxExclusiveAmount currencyID="EUR">14\.63</);
  assert.match(b, /TaxAmount currencyID="EUR">3\.37</);
  assert.match(b, /PayableAmount currencyID="EUR">18\.00</);
  assert.match(c, /CreditNoteTypeCode>381</);
  assert.ok(c.includes(final.number));
  assert.equal((c.match(/<cac:CreditNoteLine>/g) || []).length, 2);
  assert.match(c, /PayableAmount currencyID="EUR">4\.00</);
  assert.throws(() => ubl({ ...final, grossCents: 3001 }, testBank));
  assert.throws(() =>
    ubl(
      {
        ...final,
        snapshot: { ...final.snapshot, structuredDelivery: "outside" },
      },
      testBank,
    ),
  );
  assert.throws(() => ubl(final));
  assert.throws(() => ubl({ ...initial, issueDate: "2026-12-31" }));
  assert.throws(() =>
    ubl({
      ...initial,
      snapshot: {
        ...initial.snapshot,
        buyer: { ...snapshot.checkout.billing, type: "private" },
      },
    }),
  );
  const party = { ...snapshot.checkout.billing, vatId: "SK7000000000" };
  const group = ubl({
    ...initial,
    snapshot: { ...initial.snapshot, buyer: party },
  });
  assert.equal(group.receiver, "0245:0000000000");
  assert.match(group.payload, /CompanyID>SK7000000000</);
});

test("preview, missing credentials and disabled issuance never establish a connection", () => {
  const mock = network();
  for (const missing of Object.keys(env))
    assert.equal(
      provider({ ...env, [missing]: undefined }, mock.fetch),
      undefined,
    );
  assert.equal(
    provider({ ...env, PIXEA_ENVIRONMENT: "preview" }, mock.fetch),
    undefined,
  );
  assert.equal(
    provider({ ...env, PIXEA_VERTECO_CLIENT_SECRET: "wrong" }, mock.fetch),
    undefined,
  );
  assert.deepEqual(mock.calls, []);
});

async function shop(t) {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  const mock = network();
  const client = provider(env, mock.fetch);
  const post = (id, cmd = advance, clock = () => now) =>
    issue(db, id, cmd, "admin", now, 0, client, clock);
  const review = (doc, offset = 60000) =>
    checkDelivery(db, client, doc.orderId, doc.id, now + offset);
  const send = (doc, offset = 120000) =>
    dispatch(db, client, doc.orderId, doc.id, () => now + offset);
  return { db, mock, client, post, review, send };
}

test("unregistered or invalid recipients and midnight cannot issue or leave gaps", async (t) => {
  const { db, mock, post } = await shop(t);
  await insert(db, "1");
  await insert(db, "2");
  await assert.rejects(issue(db, "1", advance, "admin", now));
  await assert.rejects(post("1", advance, () => now + 86400000));
  mock.mode = "seller";
  await assert.rejects(post("1"), { code: "seller" });
  for (const mode of ["missing", "invalid", "stale"]) {
    mock.mode = mode;
    await assert.rejects(
      post("1"),
      (e) => e.code === (mode === "invalid" ? "invalid" : "recipient"),
    );
  }
  assert.deepEqual(await documents(db, "1"), []);
  assert.deepEqual(mock.sends, []);
  mock.mode = "refresh";
  const issued = await post("1");
  assert.equal(issued.number, "PX-Z-2027-000001");
  assert.equal(mock.calls.filter((c) => c === "/sapi/auth/token").length, 2);
  const second = await post("2");
  assert.equal(second.number, "PX-Z-2027-000002");
  const consumer = {
    ...snapshot,
    checkout: {
      ...snapshot.checkout,
      billing: { ...snapshot.checkout.billing, type: "private" },
    },
  };
  await insert(db, "3", consumer);
  await assert.rejects(post("3"));
  await issue(db, "3", advance, "admin", now);
  assert.deepEqual(await deliveries(db, "3"), []);
  assert.equal(mock.sends.length, 2);
});

test("one immutable submission per issued event, with delivery and tax receipt kept separate", async (t) => {
  const { db, mock, post, review, send } = await shop(t);
  await insert(db, "1");
  const [first, retry] = await Promise.all([post("1"), post("1")]);
  assert.equal(first.id, retry.id);
  await send(first);
  assert.equal(mock.sends.length, 1);
  const final = await post("1", supply);
  const correction = await post("1", credit(final));
  assert.equal(mock.sends.length, 3);
  assert.deepEqual(await post("1", credit(final)), correction);
  for (const [index, doc] of [first, final, correction].entries()) {
    const body = mock.sends[index];
    assert.ok(body.payload.includes(doc.number));
    assert.equal(checksum(body.payload), body.checksum);
    assert.equal(body.metadata.documentId, doc.id);
    const pending = (await deliveries(db, "1")).find(
      (d) => d.invoiceId === doc.id,
    );
    assert.equal(pending.state, "pending");
    assert.equal(pending.deliveredAt, null);
    await review(doc);
    const delivered = (await deliveries(db, "1")).find(
      (d) => d.invoiceId === doc.id,
    );
    assert.equal(delivered.state, "delivered");
    assert.equal(delivered.report.outcome, "accepted");
    assert.equal(delivered.report.c5Detail, undefined);
    await send(doc);
  }
  assert.equal(mock.sends.length, 3);
  assert.equal(await db.prepare("SELECT count(*) n FROM outbox").first("n"), 3);
  assert.equal(
    await db.prepare('SELECT settledCents FROM "order"').first("settledCents"),
    1200,
  );
  assert.deepEqual(await deliveries(db, "2"), []);
});

test("resolve uncertain delivery by number and exact XML hash before allowing the same request", async (t) => {
  const { db, mock, post, review, send } = await shop(t);
  await insert(db, "1");
  mock.mode = "timeout";
  const doc = await post("1");
  const current = async () => (await deliveries(db, "1"))[0];
  assert.equal((await current()).state, "unknown");
  await send(doc);
  assert.equal(mock.sends.length, 1);
  const sent = [...mock.accepted.values()][0];
  const hash = sent.xmlSha256;
  sent.xmlSha256 = "a".repeat(64);
  await assert.rejects(review(doc), { code: "mismatch" });
  assert.equal((await current()).state, "unknown");
  sent.xmlSha256 = hash;
  await review(doc);
  assert.equal((await current()).state, "delivered");
  assert.equal(mock.sends.length, 1);
  await insert(db, "2");
  mock.mode = "lost";
  const other = await post("2");
  await review(other);
  await assert.rejects(send(other, 86400000));
  mock.mode = "normal";
  await Promise.all([send(other), send(other)]);
  assert.equal(mock.sends.length, 3);
  assert.deepEqual(mock.sends[1], mock.sends[2]);
});

test("synchronous and accepted-envelope rejections preserve the provider ID and never resubmit", async (t) => {
  const { db, mock, post, review, send } = await shop(t);
  for (const [index, mode] of ["refuse", "reject"].entries()) {
    const id = String(index + 1);
    await insert(db, id);
    mock.mode = mode;
    const doc = await post(id);
    await review(doc);
    await send(doc);
    const [delivery] = await deliveries(db, id);
    assert.equal(delivery.providerId, "document-" + doc.id);
    assert.equal(delivery.state, "failed");
    assert.equal(delivery.deliveredAt, null);
  }
  assert.equal(mock.sends.length, 2);
});

test("hourly checks follow late C5 verdicts even when delivery to the buyer fails", async (t) => {
  const { db, mock, post } = await shop(t);
  const poll = () => reconcileDeliveries({ ...env, DB: db }, mock.fetch);
  for (const [index, mode] of ["normal", "undeliverable", "refuse"].entries()) {
    const id = String(index + 1);
    await insert(db, id);
    mock.mode = mode;
    await post(id);
  }
  const [delivered, failed] = [...mock.accepted.values()];
  delivered.fsReport = { state: "reported", outcome: null };
  failed.fsReport = { state: "pending" };
  await poll();
  const current = async (id) => (await deliveries(db, id))[0];
  assert.equal((await current("1")).state, "delivered");
  assert.equal((await current("1")).report.outcome, null);
  assert.equal((await current("2")).state, "failed");
  assert.equal((await current("2")).report.state, "pending");
  assert.equal((await current("3")).report, null);
  delivered.fsReport = {
    state: "reported",
    c5ResponseCode: "RE",
    outcome: "rejected",
  };
  failed.fsReport = {
    state: "reported",
    c5ResponseCode: "AP",
    outcome: "accepted",
  };
  await poll();
  assert.equal((await current("1")).state, "delivered");
  assert.equal((await current("1")).report.outcome, "rejected");
  assert.equal((await current("2")).state, "failed");
  assert.equal((await current("2")).report.outcome, "accepted");
  const count = mock.calls.length;
  await poll();
  assert.equal(mock.calls.length, count);
  assert.equal(mock.sends.length, 3);
});

test("number contention and a failed delivery insert leave no orphan invoices", async (t) => {
  const { db, mock, post } = await shop(t);
  await insert(db, "1");
  await insert(db, "2");
  await db
    .prepare(
      "CREATE TRIGGER block_send BEFORE INSERT ON invoiceDelivery BEGIN SELECT RAISE(ABORT,'hold'); END",
    )
    .run();
  await assert.rejects(post("1"));
  assert.equal(await db.prepare("SELECT count(*) n FROM outbox").first("n"), 0);
  assert.equal(mock.sends.length, 0);
  await db.prepare("DROP TRIGGER block_send").run();
  const slow = provider(env, async (url, options) => {
    if (url.endsWith("/validate")) await post("2");
    return mock.fetch(url, options);
  });
  await assert.rejects(
    issue(db, "1", advance, "admin", now, 0, slow, () => now),
    /changed/,
  );
  assert.equal(mock.sends.length, 1);
  assert.deepEqual(await documents(db, "1"), []);
  assert.deepEqual(await deliveries(db, "1"), []);
  const retry = await post("1");
  assert.equal(retry.number, "PX-Z-2027-000002");
  assert.equal(mock.sends.length, 2);
});

test("wrong submitter, changed payload, recipient mismatch, redirects and ambiguous records never trigger another send", async (t) => {
  const { db, mock, post, review, client } = await shop(t);
  await insert(db, "1");
  const redirect = provider(env, async (url, options) => {
    assert.equal(options.redirect, "manual");
    return Response.redirect("https://example.invalid", 302);
  });
  await assert.rejects(
    issue(db, "1", advance, "admin", now, 0, redirect, () => now),
    { code: "unavailable" },
  );
  await assert.rejects(issue(db, "1", advance, "", now, 0, client, () => now));
  mock.mode = "timeout";
  const doc = await post("1");
  const sent = [...mock.accepted.values()][0];
  await assert.rejects(checkDelivery(db, client, "2", doc.id, now + 60000), {
    code: "mismatch",
  });
  mock.accepted.set("duplicate", { ...sent, documentId: "duplicate" });
  await assert.rejects(review(doc), { code: "mismatch" });
  mock.accepted.delete("duplicate");
  sent.receiverParticipantId = "0245:1111111111";
  await assert.rejects(review(doc), { code: "mismatch" });
  await db.prepare("UPDATE invoiceDelivery SET payload=payload||' '").run();
  await assert.rejects(review(doc), { code: "mismatch" });
  assert.equal(mock.sends.length, 1);
});
