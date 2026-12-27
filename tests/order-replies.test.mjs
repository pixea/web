import { test } from "node:test";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { Webhook } from "standardwebhooks";
import { startShop } from "../browser/local.mjs";

const unified = "/api/webhooks/resend";

async function startInbox(t, { preview = false, route = false, support } = {}) {
  const secret = "whsec_" + randomBytes(32).toString("base64");
  const inbox = new Map(),
    retrieved = [];
  const { db, origin, mail, close } = await startShop({
    checkout: true,
    preview,
    resendSecret: secret,
    inbound: {
      route,
      inbox: support,
      get(id) {
        retrieved.push(id);
        return inbox.get(id);
      },
    },
  });
  t.after(close);
  const from = "customer@example.invalid",
    address = randomBytes(24).toString("hex") + "@pixea.sk";
  await db
    .prepare(
      `INSERT INTO "order"(id,email,status,revision,reference,total,snapshot)
    VALUES ('target',?,'delivery',4,'2601234567',1300,'{"locale":"sk","checkout":{"payment":"transfer"}}')`,
    )
    .bind(from)
    .run();
  await db
    .prepare(
      "INSERT INTO orderReplyAddress(orderId,address) VALUES('target',?)",
    )
    .bind(address)
    .run();
  const auth = {
    "Authentication-Results":
      "mx.example;\r\n dmarc=pass header.from=example.invalid",
    From: "Ľubo Šimek <customer@example.invalid>",
    Subject: "Súhlasím s úpravou",
  };
  function receive(overrides = {}) {
    const id = crypto.randomUUID();
    const item = {
      id,
      from,
      to: [address],
      headers: auth,
      subject: "Súhlasím",
      text: "Ďakujem, áno.\r\n\r\nOn Monday, Pixea wrote:\n> https://pixea.sk/sk/auth?order=private#token",
      html: "<b>Never render this</b>",
      message_id: "<" + id + "@example.invalid>",
      attachments: [],
      ...overrides,
    };
    inbox.set(id, item);
    return {
      type: "email.received",
      created_at: new Date().toISOString(),
      data: {
        email_id: id,
        message_id: item.message_id,
        from: item.from,
        to: item.to,
      },
    };
  }
  async function send(
    event,
    { at = new Date(), tamper = "", path = unified, sign = secret } = {},
  ) {
    const body = JSON.stringify(event),
      id = "msg_" + crypto.randomUUID();
    const headers = {
      "content-type": "application/json",
      "svix-id": id,
      "svix-timestamp": String(Math.floor(at.getTime() / 1000)),
      "svix-signature": new Webhook(sign).sign(id, at, body),
    };
    const res = await fetch(origin + path, {
      method: "POST",
      headers,
      body: body + tamper,
    });
    if (path !== unified) {
      const output = await res.text();
      for (const value of [
        address,
        from,
        event.data.email_id,
        headers["svix-signature"],
      ])
        assert.ok(!output.includes(value));
    }
    return res.status;
  }
  return { db, mail, receive, send, inbox, retrieved, auth, address };
}

test("a signed reply is stored once and alerts only staff, including when outgoing routing is paused", async (t) => {
  const { db, mail, receive, send, retrieved } = await startInbox(t);
  const reply = receive();
  assert.equal(await send(reply, { tamper: " " }), 401);
  assert.equal(await send(reply, { at: new Date(Date.now() - 600000) }), 401);
  assert.equal(await send(receive({ to: ["info@example.invalid"] })), 200);
  assert.equal(await send(receive({ to: ["unknown@pixea.sk"] })), 200);
  assert.equal(retrieved.length, 0);
  assert.deepEqual(await Promise.all([send(reply), send(reply)]), [200, 200]);
  assert.equal(await send(reply), 200);
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, "staff@example.invalid");
  assert.match(mail[0].text, /2601234567[^]*target#conversation/);
  assert.doesNotMatch(mail[0].text, /Ďakujem|token|Never render/);
  assert.deepEqual(
    (await db.prepare("SELECT orderId,body FROM orderReply").all()).results,
    [{ orderId: "target", body: "Ďakujem, áno." }],
  );
  assert.deepEqual(
    await db.prepare('SELECT revision,paid,status FROM "order"').first(),
    { revision: 4, paid: 0, status: "delivery" },
  );
});

test("retired paths never fetch or store incoming mail, even with a valid signature", async (t) => {
  const sign = "whsec_" + randomBytes(32).toString("base64");
  const { db, mail, receive, send, retrieved } = await startInbox(t, {
    support: "info@pixea.sk",
  });
  const event = receive();
  assert.equal(await send(event, { sign }), 401);
  for (const path of ["/api/order-replies", "/api/order-mail"]) {
    assert.equal(await send(event, { path }), 404);
    assert.equal(await send(receive({ to: ["info@pixea.sk"] }), { path }), 404);
  }
  assert.equal(mail.length, 0);
  assert.equal(retrieved.length, 0);
  assert.equal(
    await db.prepare("SELECT count(*) n FROM orderReply").first("n"),
    0,
  );
  assert.equal(
    await db.prepare("SELECT count(*) n FROM supportMessage").first("n"),
    0,
  );
  assert.equal(await send(event), 200);
  assert.equal(mail.length, 1);
  assert.equal(retrieved.length, 1);
  assert.equal(
    await db.prepare("SELECT count(*) n FROM orderReply").first("n"),
    1,
  );
});

test("ambiguous inbound mail is held by provider ID only and loops are ignored", async (t) => {
  const { db, mail, receive, send, inbox, auth } = await startInbox(t, {
    route: true,
  });
  const transient = receive();
  inbox.delete(transient.data.email_id);
  assert.equal(await send(transient), 503);
  assert.equal(
    await send(
      receive({ headers: { ...auth, "Auto-Submitted": "auto-replied" } }),
    ),
    200,
  );
  const ambiguous = [
    { from: "other@example.invalid" },
    {
      from: "Other <other@example.invalid>, Customer <customer@example.invalid>",
    },
    { from: "other@example.invalid <customer@example.invalid>" },
    { from: "Other\r\nBcc: <customer@example.invalid>" },
    { text: null },
    { text: "https://pixea.sk/en/auth?order=private#token" },
    { text: "Code: ABCD-1234" },
    { text: "A".repeat(2001) },
    { headers: null },
    { headers: { "Authentication-Results": "dmarc=fail" } },
    { headers: { "Authentication-Results": "dmarc=pass\r\nOther: fail" } },
    { attachments: [{ id: "private" }] },
    { cc: ["extra@example.invalid"] },
  ];
  for (const change of ambiguous) {
    const item = receive(change);
    assert.equal(await send(item), 200);
    assert.equal(await send(item), 200);
  }
  assert.equal(mail.length, 0);
  const rows = (await db.prepare("SELECT body,orderId FROM orderReply").all())
    .results;
  assert.equal(rows.length, ambiguous.length);
  assert.ok(rows.every((r) => r.body === null && r.orderId === null));
});

test("a preview never handles inbound email", async (t) => {
  const { receive, send, retrieved } = await startInbox(t, {
    preview: true,
    route: true,
  });
  assert.equal(await send(receive()), 404);
  assert.equal(retrieved.length, 0);
});

test("single named mailboxes match the provider copy and issued order", async (t) => {
  const { db, receive, send, address } = await startInbox(t);
  const event = receive({ to: [`Pixea <${address}>`] });
  event.data.to = [address];
  event.data.from = "Ľubo Šimek <Customer@example.invalid>";
  assert.equal(await send(event), 200);
  assert.equal(
    await db.prepare("SELECT orderId FROM orderReply").first("orderId"),
    "target",
  );
  const forged = receive();
  forged.data.from = "Customer <other@example.invalid>";
  assert.equal(await send(forged), 200);
  assert.deepEqual(
    await db
      .prepare("SELECT body,orderId FROM orderReply WHERE id=?")
      .bind("resend-" + forged.data.email_id)
      .first(),
    { body: null, orderId: null },
  );
});

test("the public support inbox is opt-in and does not ingest staff, mixed or unknown root recipients", async (t) => {
  const { db, receive, send, retrieved } = await startInbox(t, { route: true });
  assert.equal(await send(receive({ to: ["info@pixea.sk"] })), 200);
  assert.equal(retrieved.length, 0);
  assert.equal(
    (await db.prepare("SELECT count(*) n FROM supportMessage").first()).n,
    0,
  );
});

test("only the approved root inbox and exact issued routes can receive support replies", async (t) => {
  const { db, mail, receive, send, retrieved, auth } = await startInbox(t, {
    support: "info@pixea.sk",
    route: true,
  });
  for (const to of [
    ["staff@pixea.sk"],
    ["info@pixea.sk", "staff@pixea.sk"],
    ["staff@pixea.sk, Pixea <info@pixea.sk>"],
    ["info@pixea.sk <staff@pixea.sk>"],
    ["info+private@pixea.sk"],
    ["info@reply.pixea.sk"],
    ["s-" + "a".repeat(48) + "@pixea.sk"],
    ["a".repeat(48) + "@pixea.sk"],
  ]) {
    assert.equal(await send(receive({ to })), 200);
  }
  const to = ["info@pixea.sk"];
  const cc = receive({ to });
  cc.data.cc = ["staff@pixea.sk"];
  assert.equal(await send(cc), 200);
  assert.equal(retrieved.length, 0);
  const original = receive({
    to,
    from: '"Šimek, Ľubo" <customer@example.invalid>',
    subject: "Re: Objednávka #2601234567",
    text: "Pozdravujem vás!\n> https://pixea.sk/sk/auth?order=old#private",
  });
  assert.deepEqual(
    await Promise.all([send(original), send(original)]),
    [200, 200],
  );
  assert.equal(await send(original), 200);
  const thread = await db.prepare("SELECT * FROM supportThread").first();
  assert.equal(thread.contact, "customer@example.invalid");
  assert.match(thread.address, /^s-[a-f0-9]{48}@pixea\.sk$/);
  assert.equal(thread.id, original.data.email_id);
  const followup = receive({
    to: [thread.address],
    text: "Ešte prosím jednu sadu.",
  });
  assert.equal(await send(followup), 200);
  assert.deepEqual(
    (
      await db
        .prepare(
          "SELECT body FROM supportMessage WHERE threadId=? ORDER BY rowid",
        )
        .bind(thread.id)
        .all()
    ).results,
    [{ body: "Pozdravujem vás!" }, { body: "Ešte prosím jednu sadu." }],
  );
  const other = receive({ to, subject: "Re: Objednávka #2601234567" });
  assert.equal(await send(other), 200);
  assert.equal(
    (await db.prepare("SELECT count(*) n FROM supportThread").first()).n,
    2,
  );
  for (const change of [
    { to: [thread.address], from: "stranger@example.invalid" },
    { text: "https://shop.example.invalid/account/#private" },
    { attachments: [{ id: "private" }] },
    { headers: null },
    { text: null },
    { subject: "Overovací kód ABCD-1234" },
    { from: "staff@pixea.sk" },
    { text: "Your verification code is 000000." },
  ]) {
    const event = receive({ to, ...change });
    assert.equal(await send(event), 200);
    assert.deepEqual(
      await db
        .prepare(
          "SELECT threadId,body,messageId FROM supportMessage WHERE id=?",
        )
        .bind(event.data.email_id)
        .first(),
      { threadId: null, body: null, messageId: null },
    );
  }
  const loop = receive({
    to,
    headers: { ...auth, "Auto-Submitted": "auto-generated" },
  });
  const robot = receive({ to, from: "Alerts <no-reply@example.invalid>" });
  assert.equal(await send(robot), 200);
  assert.equal(
    await db
      .prepare("SELECT 1 FROM supportMessage WHERE id=?")
      .bind(robot.data.email_id)
      .first(),
    null,
  );
  assert.equal(await send(loop), 200);
  assert.equal(
    await db
      .prepare("SELECT 1 FROM supportMessage WHERE id=?")
      .bind(loop.data.email_id)
      .first(),
    null,
  );
  assert.equal(
    (await db.prepare("SELECT count(*) n FROM orderReply").first()).n,
    0,
  );
  assert.equal(mail.length, 0);
});
