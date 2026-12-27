import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Webhook } from "standardwebhooks";
import { startShop } from "../browser/local.mjs";
import { lookup, orderFilter } from "../src/shop/order-lookup.ts";
import { messageHistory } from "../src/shop/message-history.ts";
import { pendingMail, deliver } from "../src/shop/outbox.ts";

const address = "customer@example.invalid";
const from = "Pixea <no-reply@pixea.sk>";
const subject = "Správa k objednávke";
const provider = crypto.randomUUID();

const unified = "/api/webhooks/resend";
const dedicated = "/api/order-mail";

async function seed(t, { preview = false, sent, fallback = false } = {}) {
  const secret = "whsec_" + randomBytes(32).toString("base64");
  const { db, origin, mail, close } = await startShop({
    checkout: true,
    preview,
    resendSecret: fallback ? undefined : secret,
    inbound: fallback ? { secret } : undefined,
    sent,
  });
  t.after(close);
  for (const [id, reference, status, number] of [
    ["one", "0139006428", "new", "+421 900 123 456"],
    ["two", "1234567890", "delivered", "0900/123.456"],
    ["three", "0234567890", "processed", "(00421) 900-123-456"],
  ]) {
    await db
      .prepare(
        `INSERT INTO "order"(id,reference,email,status,phone,total,snapshot)
      VALUES (?,?,?,?,?,1200,'{"locale":"sk","checkout":{"payment":"transfer"}}')`,
      )
      .bind(id, reference, address, status, number)
      .run();
  }
  async function webhook(
    tag,
    changes = {},
    { type = "email.sent", tamper = "", path = unified, sign = secret } = {},
  ) {
    const id = "msg_" + crypto.randomUUID(),
      date = new Date();
    const payload = JSON.stringify({
      type,
      created_at: date.toISOString(),
      data: {
        email_id: provider,
        from,
        to: [address],
        subject,
        tags: { pixea: tag },
        ...changes,
      },
    });
    const response = await fetch(origin + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "svix-id": id,
        "svix-timestamp": String(Math.floor(date.getTime() / 1000)),
        "svix-signature": new Webhook(sign).sign(id, date, payload),
      },
      body: payload + tamper,
    });
    return response.status;
  }
  return { db, mail, webhook, origin };
}

test("staff lookup covers active and past orders with the phone index and exact contacts", async (t) => {
  const { db } = await seed(t);
  for (const value of [
    "  CUSTOMER@example.invalid ",
    "+421 900123456",
    "0900/123 456",
    "(00421) 900-123-456",
    "900123456",
  ]) {
    const rows = await lookup(db, value);
    assert.deepEqual(rows.map((r) => r.id).sort(), ["one", "three", "two"]);
    assert.ok(rows.every((r) => !r.phone && !r.snapshot));
  }
  for (const value of ["0139006428", "#0139006428", "# 0139006428"]) {
    assert.deepEqual(
      (await lookup(db, value)).map((r) => r.id),
      ["one"],
    );
  }
  for (const search of [
    "999",
    "421 123",
    "%",
    "' OR 1=1",
    "@example.invalid",
    "0".repeat(300),
  ])
    assert.deepEqual(await lookup(db, search), []);
  const filter = orderFilter("+421 900 123 456");
  const plan = await db
    .prepare('EXPLAIN QUERY PLAN SELECT id FROM "order" o WHERE ' + filter.sql)
    .bind(...filter.params)
    .all();
  assert.match(JSON.stringify(plan.results), /orders_by_phone/);
});

test("customer history combines direct mail with retained notes but omits internals, auth links and pending copies", async (t) => {
  const { db } = await seed(t);
  for (const [id, staff, note, sent] of [
    ["old", 0, "Spracované", 1],
    ["status", 0, null, 1],
    ["private", 0, "https://pixea.sk/sk/auth?order=1#token", 1],
    ["secret", 1, "PRIVATE", 1],
    ["unsent", 0, "WAIT", 0],
  ]) {
    await db
      .prepare(
        "INSERT INTO outbox(id,orderId,staff,status,revision,note,payload,sent) VALUES(?,'one',?,'delivery',2,?,'never expose',?)",
      )
      .bind(id, staff, note, sent ? new Date().toISOString() : null)
      .run();
  }
  await db
    .prepare(
      "INSERT INTO directMail(id,recipient,locale,subject,note,sent) VALUES('direct-test',?,'sk',?,'Ďakujeme.',?)",
    )
    .bind(address, subject, new Date().toISOString())
    .run();
  const items = await messageHistory(db, " CUSTOMER@example.invalid ");
  assert.equal(items.length, 4);
  assert.match(JSON.stringify(items), /Spracované/);
  assert.match(JSON.stringify(items), /Ďakujeme/);
  assert.doesNotMatch(JSON.stringify(items), /never expose|token|PRIVATE|WAIT/);
  assert.equal((await messageHistory(db, "#0139006428")).length, 3);
  assert.equal((await messageHistory(db, "0900 123 456")).length, 3);
  assert.equal((await messageHistory(db, "")).length, 4);
});

test("signed sent receipts match unique tag and envelope, and advance a stalled customer queue once", async (t) => {
  const { db, mail, webhook } = await seed(t);
  const tag = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO outbox(id,orderId,staff,status,revision,note,payload,tag) VALUES('lost','one',0,'processed',1,'Hello',?,?)",
    )
    .bind(
      JSON.stringify({
        from,
        to: address,
        subject,
        tags: [{ name: "pixea", value: tag }],
        firstAttemptAt: Date.now() - 86400000,
      }),
      tag,
    )
    .run();
  await db
    .prepare(
      "INSERT INTO outbox(id,orderId,staff,status,revision,note) VALUES('next','one',0,'processed',2,'Second message')",
    )
    .run();
  assert.equal(await webhook(tag, {}, { tamper: " " }), 401);
  assert.equal(await webhook(tag, {}, { path: dedicated }), 404);
  assert.equal(await webhook(tag, {}, { type: "email.received" }), 503);
  for (const type of [
    "email.failed",
    "email.suppressed",
    "email.scheduled",
    "email.unknown",
    "contact.created",
  ])
    assert.equal(await webhook(tag, {}, { type }), 200);
  for (const changes of [
    { to: ["wrong@example.invalid"] },
    { to: [address, address] },
    { tags: {} },
    { from: "other@example.invalid" },
    { subject: "Wrong" },
    { tags: { pixea: crypto.randomUUID() } },
  ])
    assert.equal(await webhook(tag, changes), 200);
  assert.equal(mail.length, 0);
  assert.equal((await pendingMail(db, "one"))[0].count, 2);
  assert.deepEqual(await Promise.all([webhook(tag), webhook(tag)]), [200, 200]);
  assert.equal(mail.length, 1);
  assert.match(mail[0].text, /Second message/);
  const accepted = await db
    .prepare("SELECT providerId,payload,sent FROM outbox WHERE id='lost'")
    .first();
  assert.equal(accepted.providerId, provider);
  assert.equal(accepted.payload, null);
  assert.ok(accepted.sent);
  assert.equal((await pendingMail(db, "one")).length, 0);
  assert.equal(
    (await db.prepare("SELECT providerId FROM outbox WHERE id='next'").first())
      .providerId,
    "local-1",
  );
});

test("direct mail locks and keeps its provider tag across retries", async (t) => {
  const sign = "whsec_" + randomBytes(32).toString("base64");
  const { db, webhook } = await seed(t, { sent: { secret: sign } });
  const id = "direct-" + crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO directMail(id,recipient,locale,subject,note) VALUES(?,?,'sk',?,'Ďakujeme.')",
    )
    .bind(id, address, subject)
    .run();
  const copies = [];
  const attempt = () =>
    deliver(
      db,
      id,
      false,
      async () => ({ from, to: address, subject }),
      async (payload) => {
        copies.push(payload);
        return {
          data: null,
          error: { name: "application_error", statusCode: 504 },
        };
      },
    );
  await attempt();
  await attempt();
  assert.deepEqual(copies[1], copies[0]);
  assert.equal((await pendingMail(db, id)).length, 1);
  const tag = copies[0].tags[0].value;
  assert.equal(await webhook(tag, {}, { sign }), 401);
  assert.equal(await webhook(tag, {}, { path: dedicated }), 401);
  assert.equal(
    await webhook(tag, {}, { path: dedicated, sign, type: "email.received" }),
    200,
  );
  assert.equal((await pendingMail(db, id)).length, 1);
  assert.equal(await webhook(tag, {}, { path: dedicated, sign }), 200);
  assert.equal(await webhook(tag), 200);
  assert.equal((await pendingMail(db, id)).length, 0);
  assert.equal((await messageHistory(db, address)).length, 1);
});

test("sent events never run in a branch preview", async (t) => {
  const { webhook } = await seed(t, { preview: true });
  assert.equal(await webhook(crypto.randomUUID()), 404);
});

test("the webhook requires an isolated runtime secret and signed body", async (t) => {
  const { webhook, origin } = await seed(t);
  assert.equal((await fetch(origin + unified, { method: "POST" })).status, 401);
  assert.equal(
    await webhook(crypto.randomUUID(), {}, { type: "unknown", tamper: " " }),
    401,
  );
  assert.equal(await webhook(crypto.randomUUID(), {}, { type: null }), 400);
  assert.equal(
    await webhook(crypto.randomUUID(), { subject: "X".repeat(65536) }),
    413,
  );
  const secret = "whsec_" + randomBytes(32).toString("base64");
  const { origin: disabled, close } = await startShop({
    resendSecret: secret,
    sent: { secret },
  });
  t.after(close);
  for (const path of [unified, dedicated])
    assert.equal(
      (await fetch(disabled + path, { method: "POST" })).status,
      404,
    );
});

test("the existing signing secret handles later evidence of acceptance without a second send", async (t) => {
  const { db, mail, webhook } = await seed(t, { fallback: true });
  for (const type of [
    "email.delivered",
    "email.opened",
    "email.clicked",
    "email.delivery_delayed",
    "email.complained",
    "email.bounced",
  ]) {
    const id = "direct-" + crypto.randomUUID(),
      tag = crypto.randomUUID(),
      email_id = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO directMail(id,recipient,locale,subject,note,payload,tag) VALUES(?,?,'sk',?,'Ahoj',?,?)",
      )
      .bind(
        id,
        address,
        subject,
        JSON.stringify({ from, to: address, subject }),
        tag,
      )
      .run();
    assert.equal(
      await webhook(
        tag,
        { email_id, message_id: "<reply@example.invalid>" },
        { type: "email.received" },
      ),
      200,
    );
    assert.equal(
      await webhook(tag, { email_id }, { path: "/api/order-replies" }),
      200,
    );
    assert.equal((await pendingMail(db, id)).length, 1);
    assert.equal(await webhook(tag, { email_id }, { type }), 200);
    assert.equal(await webhook(tag), 200);
    assert.deepEqual(
      await db
        .prepare("SELECT providerId,payload FROM directMail WHERE id=?")
        .bind(id)
        .first(),
      { providerId: email_id, payload: null },
    );
  }
  assert.equal(mail.length, 0);
});
