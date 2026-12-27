import { publicationVersion } from "../src/shop/rewards.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { notify } from "../retention/notifications.mjs";
import { day } from "../retention/storage.mjs";
import { applyDiscount, reminderDiscount } from "../src/shop/discounts.ts";
import { commitOrder } from "../src/shop/submit.ts";

test("the order allocator discounts print lines once, rounds across lines and never combines savings", () => {
  const item = { id: "line" };
  const a = { item, perPhoto: true, cents: 110 };
  const b = { item, perPhoto: false, cents: 800 };
  const rule = {
    source: "reminder",
    reason: "saved-cart",
    percent: 5,
    printsOnly: true,
  };
  const quote = applyDiscount([a, b, a], rule);
  assert.deepEqual(
    quote.lines.map((line) => line.cents),
    [104, 800, 105],
  );
  assert.equal(quote.reward.eligible, 220);
  assert.equal(quote.reward.cents, 11);
  assert.equal(applyDiscount([b], rule).reward, undefined);
  assert.equal(applyDiscount(quote.lines, rule).reward, undefined);
  for (const other of [
    { galleryDiscountCents: 100 },
    { discount: 10 },
    { beforeReward: 1000 },
    { reward: { cents: 100 } },
  ]) {
    assert.equal(
      applyDiscount([a, { ...b, ...other }], rule).reward,
      undefined,
    );
  }
  for (const percent of [0, -5, 2.4, 100])
    assert.equal(applyDiscount([a], { ...rule, percent }).reward, undefined);
});

test("each interval authorizes one real print saving and D1 rejects stale, changed and stacked quotes", async (t) => {
  const { db, mf, close } = await startShop();
  t.after(close);
  const now = Date.now();
  const email = "offer@example.invalid";
  const user = "owner";
  const product = await db.prepare("SELECT * FROM product").first();
  for (const key of ["name", "size", "configuration", "files", "pricing"])
    product[key] = JSON.parse(product[key]);
  const photos = await mf.getR2Bucket("PHOTOS");
  const s3Key = "a".repeat(64) + "/" + crypto.randomUUID();
  await photos.put("original/" + s3Key, "file");
  const line = {
    id: "item",
    productId: "sample",
    size: { dimensions: [100, 150] },
    files: {
      pieces: 3,
      items: [
        { s3Key, size: 4, name: "private.jpg", id: "one", hasThumbnail: false },
      ],
    },
  };
  const content = {
    id: "test",
    locale: "en",
    saved: new Date(now - 7 * day).toISOString(),
    items: [line],
  };
  const cart = { source: "user", userId: user, content };
  const catalog = [product];
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified,cart,reminderLocale) VALUES(?,?,1,?,'en')",
    )
    .bind(user, email, JSON.stringify(content))
    .run();
  const sent = [];
  const send = (when) =>
    notify(
      { DB: db, AUTH_SECRET: "fixture", PHOTOS: photos },
      when,
      (_key, _email, _subject, text, _headers, html) => {
        sent.push({ text, html });
      },
    );
  const first = now - 6 * day;
  const checkout = {
    email,
    phone: "0911111111",
    delivery: "courier",
    address: {},
  };
  const snapshot = (since) => {
    const { lines, saving } = reminderDiscount(
      user,
      email,
      content,
      catalog,
      since,
    );
    return {
      lines,
      checkout,
      total: 1040,
      reward: saving,
      deliveryFee: 350,
      paymentFee: 120,
    };
  };
  const submit = (data) =>
    commitOrder(db, cart, user, "owner", "quote", data, catalog);
  const current = snapshot(now);
  assert.equal(await submit(current), null);
  await Promise.all([send(first), send(first)]);
  await send(now - day);
  assert.equal(sent.length, 1);
  assert.equal(await submit(snapshot(first)), null);
  await send(now);
  assert.equal(sent.length, 2);
  assert.notEqual(sent[0].text, sent[1].text);
  for (const message of sent)
    for (const body of Object.values(message)) {
      assert.match(body, /5% off your prints/);
      assert.match(body, /0\.30/);
      assert.doesNotMatch(body, /private\.jpg|example\.invalid/);
    }
  for (const altered of [
    { cents: 31 },
    { percent: 6 },
    { eligible: 1070 },
    { expiresAt: now + 5 * day },
  ])
    assert.equal(
      await submit({ ...current, reward: { ...current.reward, ...altered } }),
      null,
    );
  assert.equal(await submit({ ...current, total: 1039 }), null);
  await db
    .prepare('INSERT INTO "order"(id,email) VALUES(?,?)')
    .bind("earlier", email)
    .run();
  await db
    .prepare(
      "INSERT INTO feedback(orderId,response,userId,percent) VALUES('earlier','ok',?,5)",
    )
    .bind(user)
    .run();
  await db
    .prepare(
      "INSERT INTO feedbackPublication(orderId,locale,permissionVersion) VALUES('earlier', 'en', ?)",
    )
    .bind(publicationVersion)
    .run();
  assert.equal(await submit(current), null);
  await db
    .prepare("UPDATE user SET cart=? WHERE id=?")
    .bind(JSON.stringify({ ...content, id: "edited" }), user)
    .run();
  await send(now);
  assert.equal(sent.length, 3);
  assert.doesNotMatch(sent[2].text, /% off|Save €/);
  await db
    .prepare("UPDATE user SET cart=? WHERE id=?")
    .bind(JSON.stringify(content), user)
    .run();
  await db.prepare("DELETE FROM feedbackPublication").run();
  await db.prepare("DELETE FROM feedback").run();
  await db
    .prepare(
      "INSERT INTO customerPrice(userId,productId,percent,revision,changedBy) VALUES(?, 'sample',10,'price','admin')",
    )
    .bind(user)
    .run();
  assert.equal(await submit(current), null);
  await db
    .prepare("UPDATE user SET cart=? WHERE id=?")
    .bind(JSON.stringify({ ...content, id: "agreed" }), user)
    .run();
  await send(now);
  assert.equal(sent.length, 4);
  assert.doesNotMatch(sent[3].text, /% off|Save €/);
  await db.prepare("DELETE FROM customerPrice").run();
  const edited = {
    ...content,
    saved: new Date(now).toISOString(),
    items: [{ ...line, files: { ...line.files, pieces: 4 } }],
  };
  const refreshed = reminderDiscount(user, email, edited, catalog, now);
  const updated = {
    ...current,
    lines: refreshed.lines,
    reward: refreshed.saving,
    total: 1230,
  };
  assert.equal(updated.reward.cents, 40);
  const attempt = (buyer, bag, quote, key) =>
    commitOrder(
      db,
      { source: "user", userId: buyer, content: bag },
      buyer,
      buyer,
      key,
      quote,
      catalog,
    );
  const store = (bag) =>
    db
      .prepare("UPDATE user SET cart=? WHERE id=?")
      .bind(JSON.stringify(bag), user)
      .run();
  const replacement = { ...content, id: "new" };
  await store(replacement);
  assert.equal(await attempt(user, replacement, current, "new"), null);
  const other = "another@example.invalid";
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified,cart) VALUES('other',?,1,?)",
    )
    .bind(other, JSON.stringify(content))
    .run();
  assert.equal(
    await attempt(
      "other",
      content,
      { ...current, checkout: { ...checkout, email: other } },
      "other",
    ),
    null,
  );
  await store(edited);
  assert.equal(await attempt(user, edited, current, "stale"), null);
  const buy = () => attempt(user, edited, updated, "quote");
  const accepted = await Promise.all([buy(), buy()]);
  assert.equal(accepted.filter(Boolean).length, 1);
  const row = await db
    .prepare('SELECT total,snapshot FROM "order" WHERE checkoutKey=?')
    .bind("quote")
    .first();
  assert.equal(row.total, 1230);
  assert.equal(JSON.parse(row.snapshot).reward.cents, 40);
  await store(edited);
  assert.equal(await attempt(user, edited, updated, "again"), null);
  assert.equal(
    await db
      .prepare("SELECT count(*) n FROM retentionLog WHERE state='redeemed'")
      .first("n"),
    1,
  );
});
