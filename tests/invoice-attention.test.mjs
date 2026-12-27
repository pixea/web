import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { businessCutoff } from "../src/shop/attention.ts";
import { issue } from "../src/shop/invoices/ledger.ts";
import {
  deliveryFailures,
  issueFailures,
} from "../src/shop/invoices/attention.ts";
import { provider } from "../src/shop/verteco/client.ts";
import { checkDelivery } from "../src/shop/verteco/queue.ts";
import { now, supply, credit } from "./accounting/structured.mjs";
import { env, network, insert } from "./accounting/verteco.mjs";

const advance = { kind: "advance" };
async function shop(t) {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  const mock = network();
  const client = provider(env, mock.fetch);
  const post = (id, cmd = advance, at = now) =>
    issue(db, id, cmd, "staff", at, 0, client, () => at);
  const checks = (at) => deliveryFailures(db, at, businessCutoff(at, 6));
  return { db, mock, client, post, checks };
}

test("only failed attempts are recorded, keeping the oldest time without storing input or blocking retries", async (t) => {
  const { db, mock, post } = await shop(t);
  await insert(db, "1");
  await assert.rejects(post("1", supply));
  mock.mode = "missing";
  await assert.rejects(post("1"), { code: "recipient" });
  assert.deepEqual(await issueFailures(db), []);
  mock.mode = "invalid";
  await assert.rejects(post("1"), { code: "invalid" });
  mock.mode = "normal";
  await db
    .prepare(
      "CREATE TRIGGER reject_insert BEFORE INSERT ON invoice BEGIN SELECT RAISE(ABORT,'unsafe test text'); END",
    )
    .run();
  await assert.rejects(post("1", advance, now + 60000));
  const failures = await issueFailures(db);
  assert.deepEqual(failures, [
    {
      orderId: "1",
      reference: "0000000001",
      kind: "advance",
      attemptedAt: new Date(now).toISOString(),
      reason: "ledger",
      number: null,
    },
  ]);
  assert.equal(
    await db.prepare("SELECT count(*) n FROM invoice").first("n"),
    0,
  );
  assert.equal(await db.prepare("SELECT count(*) n FROM outbox").first("n"), 0);
  assert.deepEqual(mock.sends, []);
  await db.prepare("DROP TRIGGER reject_insert").run();
  await post("1");
  assert.deepEqual(await issueFailures(db), []);
  assert.equal(
    await db.prepare("SELECT count(*) n FROM invoiceFailure").first("n"),
    0,
  );
  const original = await post("1", supply);
  mock.mode = "invalid";
  await assert.rejects(post("1", credit(original)));
  assert.equal((await issueFailures(db))[0].number, original.number);
  assert.equal((await issueFailures(db))[0].reason, "validation");
  mock.mode = "normal";
  await post("1", credit(original));
  assert.deepEqual(await issueFailures(db), []);
  assert.equal(
    await db.prepare('SELECT settledCents FROM "order"').first("settledCents"),
    1200,
  );
});

test("stale provider responses and unavailable attention storage cannot alter issuance", async (t) => {
  const { db, mock, post } = await shop(t);
  await insert(db, "1");
  const unavailable = provider(env, async (url, options) => {
    if (url.endsWith("/validate")) {
      await post("1");
      return Response.json({}, { status: 503 });
    }
    return mock.fetch(url, options);
  });
  await assert.rejects(
    issue(db, "1", advance, "staff", now, 0, unavailable, () => now),
    { code: "unavailable" },
  );
  assert.deepEqual(await issueFailures(db), []);
  assert.equal(
    await db.prepare("SELECT count(*) n FROM invoiceFailure").first("n"),
    0,
  );
  await insert(db, "2");
  const offline = provider(env, async () => Response.json({}, { status: 503 }));
  await assert.rejects(
    issue(db, "2", advance, "staff", now, 0, offline, () => now),
    { code: "unavailable" },
  );
  assert.equal((await issueFailures(db))[0].reason, "provider");
  await db.prepare("UPDATE \"order\" SET cancelledAt=1 WHERE id='2'").run();
  assert.deepEqual(await issueFailures(db), []);
  await db
    .prepare("ALTER TABLE invoiceFailure RENAME TO offline_failure")
    .run();
  await insert(db, "3");
  const confirmed = await post("3");
  assert.equal(confirmed.number, "PX-Z-2027-000002");
  assert.equal(mock.sends.length, 2);
  await assert.rejects(issueFailures(db));
});

test("delivery failures, pending receipts and C5 decisions resolve independently across a weekend", async (t) => {
  const { db, mock, client, post, checks } = await shop(t);
  const sixHoursLater = Date.parse("2027-01-11T13:00:00Z");
  await insert(db, "1");
  const doc = await post("1");
  const record = mock.accepted.get("document-" + doc.id);
  const review = () => checkDelivery(db, client, "1", doc.id, now + 90000);
  assert.deepEqual(await checks(sixHoursLater - 1), []);
  assert.equal((await checks(sixHoursLater))[0].status, "pending");
  record.fsReport = {
    state: "reported",
    reportedAt: new Date(now).toISOString(),
  };
  await review();
  assert.deepEqual(await checks(sixHoursLater - 1), []);
  const [delayed] = await checks(sixHoursLater);
  assert.equal(delayed.reason, "taxReport");
  assert.equal(delayed.status, "delayed");
  record.fsReport = {
    state: "reported",
    outcome: "accepted_with_reservations",
  };
  await review();
  assert.equal((await checks(now))[0].status, "reserved");
  record.status = "undeliverable";
  record.deliveredAt = null;
  record.fsReport = { state: "reported", c5ResponseCode: "RE" };
  await review();
  assert.deepEqual(
    (await checks(now)).map((r) => r.status),
    ["failed", "rejected"],
  );
  record.fsReport = { state: "reported", outcome: "accepted" };
  await review();
  assert.deepEqual(
    (await checks(sixHoursLater)).map((r) => r.status),
    ["failed"],
  );
  record.status = "delivered";
  record.deliveredAt = new Date(now + 10000).toISOString();
  await review();
  assert.deepEqual(await checks(sixHoursLater), []);
  record.fsReport = { state: "not_required" };
  await review();
  assert.deepEqual(await checks(sixHoursLater), []);
  assert.equal(mock.sends.length, 1);
});
