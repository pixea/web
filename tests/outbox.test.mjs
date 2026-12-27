import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  cancellationId,
  deliver,
  pendingMail,
  reconcile,
} from "../src/shop/outbox.ts";

const day = 86_400_000;
const accepted = { data: { id: "local" }, error: null };
const rejected = {
  data: null,
  error: { name: "rate_limit_exceeded", statusCode: 429 },
};
const timeout = {
  data: null,
  error: { name: "application_error", statusCode: 504 },
};

async function fixture(t) {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db
    .prepare(
      'INSERT INTO "order"(id,email,total,reference,snapshot) VALUES(?,?,1,?,?)',
    )
    .bind("order", "buyer@example.invalid", "000001", "{}")
    .run();
  const add = (id, revision, staff = false) =>
    db
      .prepare(
        "INSERT INTO outbox(id,orderId,staff,status,revision) VALUES(?,'order',?,'new',?)",
      )
      .bind(id, Number(staff), revision)
      .run();
  const read = (id) =>
    db.prepare("SELECT * FROM outbox WHERE id=?").bind(id).first();
  const pending = () => pendingMail(db, "order");
  const compose = async ({ id }) => ({
    subject: id,
    href: crypto.randomUUID(),
  });
  const flush = (send, staff = false) =>
    deliver(db, "order", staff, compose, send);
  return { db, add, read, pending, flush };
}

test("a lost response keeps the payload, order and provider key across concurrent retries", async (t) => {
  const { add, read, pending, flush } = await fixture(t);
  await add("dispatch", 2);
  await add("confirmation", 0);
  await add("correction", 0);
  await add("staff", 0, true);
  const attempts = [];
  const sink = new Map();
  async function send(payload, key) {
    attempts.push(key);
    assert.equal(payload.subject, key);
    assert.equal("firstAttemptAt" in payload, false);
    if (sink.has(key)) {
      assert.deepEqual(payload, sink.get(key));
      return accepted;
    }
    sink.set(key, payload);
    return key === "confirmation" ? timeout : accepted;
  }
  await flush(send);
  assert.deepEqual(attempts, ["confirmation"]);
  assert.equal((await read("dispatch")).tried, null);
  assert.equal((await pending()).length, 2);
  await Promise.all([flush(send), flush(send), flush(send, true)]);
  assert.deepEqual(
    attempts.filter((key) => key !== "staff"),
    ["confirmation", "confirmation", "correction", "dispatch"],
  );
  assert.equal(sink.size, 4);
  assert.equal((await read("confirmation")).payload, null);
  assert.deepEqual(await pending(), []);
});

test("retries cannot extend the window or clear an older uncertain acceptance", async (t) => {
  const { db, add, read, pending, flush } = await fixture(t);
  await add("question", 1);
  await add("feedback", 2);
  await add("staff", 0, true);
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  await flush(async () => timeout);
  const original = JSON.parse((await read("question")).payload);
  assert.equal(original.firstAttemptAt, now);
  t.mock.timers.tick(day - 120001);
  await flush(async () => rejected);
  assert.deepEqual(JSON.parse((await read("question")).payload), original);
  t.mock.timers.tick(1);
  const keys = [];
  const send = async (_, key) => {
    keys.push(key);
    return accepted;
  };
  await Promise.all([flush(send), flush(send, true)]);
  assert.deepEqual(keys, ["staff"]);
  const [held] = await pending();
  assert.equal(held.count, 2);
  assert.equal(held.retryable, 0);
  assert.equal((await read("feedback")).tried, null);
  assert.equal(await reconcile(db, "other", held, true), false);
  assert.equal(
    await reconcile(db, "order", { ...held, tried: null }, true),
    false,
  );
  const decisions = await Promise.all([
    reconcile(db, "order", held, true),
    reconcile(db, "order", held, true),
  ]);
  assert.equal(decisions.filter(Boolean).length, 1);
  assert.equal(await reconcile(db, "order", held, false), false);
  await flush(send);
  assert.deepEqual(keys, ["staff", "feedback"]);
  assert.deepEqual(await pending(), []);
});

test("preparation and first-attempt rejections remain retryable after a day", async (t) => {
  const { db, add, read, pending, flush } = await fixture(t);
  await add("new", 0);
  await deliver(
    db,
    "order",
    false,
    async () => {
      throw Error("Missing recipient");
    },
    assert.fail,
  );
  assert.equal((await read("new")).payload, null);
  await flush(async () => rejected);
  const original = JSON.parse((await read("new")).payload);
  assert.equal(original.firstAttemptAt, null);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + day * 3 });
  const [head] = await pending();
  assert.equal(head.retryable, 1);
  assert.equal(await reconcile(db, "order", head, true), false);
  await flush(async (payload) => {
    assert.equal(payload.href, original.href);
    return accepted;
  });
  assert.deepEqual(await pending(), []);
});

test("legacy messages wait for verification, respect live leases and release only once", async (t) => {
  const { db, add, pending, flush } = await fixture(t);
  await add("legacy", 0);
  await db
    .prepare("UPDATE outbox SET tried=?,lease='live',payload=?")
    .bind(new Date().toISOString(), JSON.stringify({ html: "private" }))
    .run();
  const [busy] = await pending();
  assert.equal(busy.busy, 1);
  assert.equal(busy.retryable, 0);
  assert.equal(await reconcile(db, "order", busy, false), false);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + day });
  const [held] = await pending();
  assert.equal(held.busy, 0);
  let count = 0;
  const send = async () => {
    count++;
    return accepted;
  };
  await flush(send);
  assert.equal(count, 0);
  assert.equal(await reconcile(db, "order", held, false), true);
  assert.equal(await reconcile(db, "order", held, true), false);
  await Promise.all([flush(send), flush(send)]);
  assert.equal(count, 1);
  assert.deepEqual(await pending(), []);
});

test("cancellation during composition prevents stale mail and supersedes paused messages", async (t) => {
  const { db, add, pending, flush } = await fixture(t);
  await add("confirmation", 0);
  await add("staff", 0, true);
  await db.prepare("UPDATE outbox SET payload='malformed' WHERE staff=1").run();
  const held = (await pending()).find((m) => m.staff);
  assert.equal(held.retryable, 0);
  let stale = false;
  await deliver(
    db,
    "order",
    false,
    async () => {
      await db.prepare('UPDATE "order" SET cancelledAt=1').run();
      await add(cancellationId("order"), 1);
      return { subject: "confirmation" };
    },
    async () => {
      stale = true;
      return accepted;
    },
  );
  assert.equal(stale, false);
  assert.equal(await reconcile(db, "order", held, false), false);
  const keys = [];
  const send = async (_, key) => {
    keys.push(key);
    return accepted;
  };
  await Promise.all([flush(send), flush(send, true)]);
  assert.deepEqual(keys, [cancellationId("order")]);
  assert.deepEqual(await pending(), []);
});

test("an expired lease cannot send or overwrite its replacement", async (t) => {
  const { db, add, read, flush } = await fixture(t);
  await add("dispatch", 1);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const deliveries = [];
  const send = async (payload) => {
    deliveries.push(payload.href);
    return accepted;
  };
  await deliver(
    db,
    "order",
    false,
    async () => {
      t.mock.timers.tick(120001);
      await flush(send);
      return { href: "obsolete" };
    },
    send,
  );
  assert.equal(deliveries.length, 1);
  assert.notEqual(deliveries[0], "obsolete");
  const row = await read("dispatch");
  assert.ok(row.sent);
  assert.equal(row.payload, null);
  assert.equal(row.lease, null);
});

test("idempotency conflicts and invalid provider success responses require evidence", async (t) => {
  const { add, pending, flush } = await fixture(t);
  await add("customer", 0);
  await add("shop", 0, true);
  await flush(async () => ({
    error: { name: "invalid_idempotent_request", statusCode: 422 },
    data: null,
  }));
  await flush(async () => ({ data: {}, error: null }), true);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + day });
  const held = await pending();
  assert.equal(held.length, 2);
  assert.ok(held.every((m) => !m.retryable));
});
