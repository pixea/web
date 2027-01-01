import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { workingHours } from "../src/shop/attention.ts";
import { changeStatus, undoStatus } from "../src/shop/lifecycle.ts";
import { deliver, queuedMail } from "../src/shop/outbox.ts";
import { statusMailId, undoMs } from "../src/shop/sequence.ts";
import { alertRecipients, setAlerts } from "../src/shop/staff-alerts.ts";
import { openTickets, tickets } from "../src/shop/tickets.ts";

const estimate = (itemId, cents) => ({ itemId, cents, entries: [] });

async function fixture(t) {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db
    .prepare(
      `INSERT INTO "order"(id,email,total,reference,snapshot,materialEstimates)
      VALUES('order','buyer@example.invalid',1,'2601001234','{}',?)`,
    )
    .bind(JSON.stringify([estimate("a", 200), estimate("b", 50)]))
    .run();
  const order = () =>
    db
      .prepare(
        'SELECT status,revision,photoExpires,materialActuals FROM "order"',
      )
      .first();
  const sent = [];
  const send = async (payload, key) => {
    sent.push(key);
    return { data: { id: key }, error: null };
  };
  const flush = (force = false) =>
    deliver(
      db,
      "order",
      false,
      async ({ id }) => ({ subject: id }),
      send,
      undefined,
      false,
      force,
    );
  const change = async (revision, from, to, at = Date.now()) => {
    const id = statusMailId(from, crypto.randomUUID());
    assert.ok(
      await changeStatus(
        db,
        { id: "order", revision, status: from },
        to,
        "",
        at,
        id,
      ),
    );
    return id;
  };
  return { db, order, sent, flush, change };
}

test("a new status can be taken back until its email leaves", async (t) => {
  const { db, order, sent, flush, change } = await fixture(t);
  const first = await change(0, "new", "processed");
  await flush();
  assert.deepEqual(sent, []);
  const [held] = await queuedMail(db, "order");
  assert.equal(held.state, "held");
  assert.equal(held.recipient, "buyer@example.invalid");
  assert.equal(await undoStatus(db, "other", first), false);
  assert.equal(await undoStatus(db, "order", first), true);
  assert.equal(await undoStatus(db, "order", first), false);
  assert.deepEqual(await order(), {
    status: "new",
    revision: 2,
    photoExpires: null,
    materialActuals: null,
  });
  assert.deepEqual(await queuedMail(db), []);

  const second = await change(2, "new", "delivered");
  assert.ok((await order()).photoExpires);
  await undoStatus(db, "order", second);
  assert.equal((await order()).photoExpires, null);

  const third = await change(4, "new", "processed");
  await flush(true);
  assert.deepEqual(sent, [third]);
  assert.equal(await undoStatus(db, "order", third), false);
  assert.equal((await order()).status, "processed");

  const late = await change(
    5,
    "processed",
    "prepared",
    Date.now() - undoMs - 1000,
  );
  await flush();
  assert.deepEqual(sent, [third, late]);
});

test("estimated materials are written off when work starts and keep corrections", async (t) => {
  const { db, order, change } = await fixture(t);
  await db
    .prepare(`UPDATE "order" SET materialActuals=?`)
    .bind(JSON.stringify([estimate("a", 300)]))
    .run();
  const mail = await change(0, "new", "processed");
  const written = [estimate("a", 300), estimate("b", 50)];
  assert.deepEqual(JSON.parse((await order()).materialActuals), written);
  await undoStatus(db, "order", mail);
  assert.deepEqual(JSON.parse((await order()).materialActuals), written);
});

test("alerts go only to verified admins who asked for them", async (t) => {
  const { db } = await fixture(t);
  for (const [id, role, verified] of [
    ["staff", "admin", 1],
    ["shop", "admin", 1],
    ["new", "admin", null],
    ["buyer", "customer", 1],
  ]) {
    await db
      .prepare("INSERT INTO user(id,email,emailVerified,roles) VALUES(?,?,?,?)")
      .bind(
        id,
        id + "@example.invalid",
        verified,
        JSON.stringify(["customer", role]),
      )
      .run();
    await setAlerts(db, id, true);
  }
  const recipients = () => alertRecipients(db, "Shop@example.invalid");
  assert.deepEqual(await recipients(), ["staff@example.invalid"]);
  await db
    .prepare(`UPDATE user SET roles='["customer"]' WHERE id='staff'`)
    .run();
  assert.deepEqual(await recipients(), []);
  await db
    .prepare(`UPDATE user SET roles='["customer","admin"]' WHERE id='staff'`)
    .run();
  await setAlerts(db, "staff", false);
  assert.deepEqual(await recipients(), []);
});

test("a conversation keeps one row and leaves the open list once handled", async (t) => {
  const { db } = await fixture(t);
  await db
    .prepare(
      `INSERT INTO orderReply(id,orderId,body,created) VALUES
      ('r1','order','First question','2026-05-01T10:00:00Z'),
      ('r2','order','Second question','2026-05-01T12:00:00Z')`,
    )
    .run();
  const list = (open) => tickets(db, { open, page: 0, inbox: false });
  assert.equal(await openTickets(db, false), 1);
  const [row, ...rest] = await list(true);
  assert.deepEqual(rest, []);
  assert.equal(row.body, "Second question");
  assert.equal(row.reference, "2601001234");
  await db.prepare("UPDATE orderReply SET reviewed='2026-05-01'").run();
  assert.equal(await openTickets(db, false), 0);
  assert.deepEqual(await list(true), []);
  assert.equal((await list(false)).length, 1);
});

test("working hours skip nights, weekends and holidays in Bratislava time", () => {
  const at = (value) => {
    const { open, change } = workingHours(Date.parse(value));
    return [open, new Date(change).toISOString()];
  };
  assert.deepEqual(at("2026-03-18T09:00:00Z"), [
    true,
    "2026-03-18T15:00:00.000Z",
  ]);
  assert.deepEqual(at("2026-03-18T05:00:00Z"), [
    false,
    "2026-03-18T07:00:00.000Z",
  ]);
  // Friday evening before the clocks change on Sunday.
  assert.deepEqual(at("2026-03-27T17:00:00Z"), [
    false,
    "2026-03-30T06:00:00.000Z",
  ]);
  assert.deepEqual(at("2026-12-31T16:00:00Z"), [
    false,
    "2027-01-04T07:00:00.000Z",
  ]);
});
