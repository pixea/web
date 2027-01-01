import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  saveResponse,
  bestReward,
  applyReward,
  publicationVersion,
} from "../src/shop/rewards.ts";
import {
  anonymous,
  feedbackStatus,
  reviewQueue,
  waitingReviews,
  reviewResponse,
  publicExcerpt,
  withdraw,
} from "../src/shop/feedback.ts";
import { commitOrder } from "../src/shop/submit.ts";

const consent = { locale: "en", version: publicationVersion };
const critical = "The paper was too glossy.";
const praise = "My favourite print.";
async function setup(t) {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db
    .prepare(
      `INSERT INTO user(id,email,emailVerified,roles) VALUES
    ('buyer','buyer@example.invalid',1,json_array('customer')),
    ('other','other@example.invalid',1,json_array('customer')),
    ('pending','pending@example.invalid',NULL,json_array('customer')),
    ('staff','staff@example.invalid',1,json_array('customer','admin'))`,
    )
    .run();
  const order = (
    id,
    userId = "buyer",
    status = "delivered",
    cancelled = null,
  ) =>
    db
      .prepare(
        `
    INSERT INTO "order"(id,email,userId,status,snapshot,cancelledAt,total) VALUES(?,'buyer@example.invalid',?,?,'{}',?,1)`,
      )
      .bind(id, userId, status, cancelled);
  const grant = (id, response = critical, locale = "en") =>
    saveResponse(db, id, "buyer", response, { ...consent, locale });
  const lookup = (id = "buyer") => db.prepare(bestReward).bind(id).first();
  const publish = (id, text, revision = 0) =>
    reviewResponse(db, "staff", id, revision, text);
  return { db, order, grant, lookup, publish };
}

test("permission is explicit, verified, tied to one delivered order and never granted retroactively", async (t) => {
  const { db, order, grant, lookup } = await setup(t);
  await db.batch([
    order("private"),
    order("guest", null),
    order("pending", "pending"),
    order("cancelled", "buyer", "delivered", 1),
    order("open", "buyer", "delivery"),
    order("other", "other"),
    order("race"),
    order("rollback"),
  ]);
  await db
    .prepare(
      "INSERT INTO feedbackPolicy(id,revision,rates,minimum) VALUES (1,1,'[99]',999)",
    )
    .run();
  for (const id of ["open", "cancelled", "other", "unknown"])
    assert.equal(await grant(id), false);
  assert.equal(
    await saveResponse(db, "pending", "pending", critical, consent),
    false,
  );
  assert.equal(
    await saveResponse(db, "guest", "other", critical, consent),
    false,
  );
  assert.equal(
    await saveResponse(db, "guest", "buyer", critical, {
      ...consent,
      version: "stale",
    }),
    false,
  );
  assert.equal(await grant("guest", " "), false);
  assert.equal(await saveResponse(db, "private", "buyer", praise), true);
  assert.equal(await grant("private"), false);
  assert.equal((await feedbackStatus(db, "private", "buyer")).percent, null);
  assert.equal(
    (await feedbackStatus(db, "private", "buyer")).permissionVersion,
    null,
  );
  assert.equal(await feedbackStatus(db, "private", "other"), null);
  await db
    .prepare("UPDATE feedback SET percent=5 WHERE orderId='private'")
    .run();
  assert.equal(await lookup(), null);
  assert.equal(await grant("guest"), true);
  assert.deepEqual(await lookup(), { orderId: "guest", percent: 5 });
  assert.equal(await lookup("other"), null);
  const results = await Promise.all([
    grant("race", critical),
    grant("race", praise),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal((await feedbackStatus(db, "race", "buyer")).percent, 5);
  assert.equal((await reviewQueue(db, "staff", 1)).results.length, 2);
  assert.equal(await waitingReviews(db), 2);
  assert.equal((await reviewQueue(db, "other", 1)).results.length, 0);
  assert.equal(await publicExcerpt(db, "en"), null);
  await db
    .prepare(
      "CREATE TRIGGER stop_review BEFORE INSERT ON feedbackPublication BEGIN SELECT RAISE(ABORT,'offline'); END",
    )
    .run();
  await assert.rejects(grant("rollback"), /offline/);
  assert.equal(await feedbackStatus(db, "rollback", "buyer"), null);
});

test("only staff can post an original excerpt and neither replacement nor withdrawal restores a hidden quote", async (t) => {
  const { db, order, grant, lookup, publish } = await setup(t);
  await db.batch([
    order("first"),
    order("second"),
    order("third"),
    order("fourth"),
  ]);
  const privateContact = "admin@example.invalid";
  await grant("first", critical + " " + privateContact);
  await grant("second", praise);
  await grant("third", "Dobré farby.", "sk");
  await grant("fourth");
  for (const text of [
    "   ",
    privateContact,
    "0917 689 802",
    "www.example.invalid",
    "https://example.invalid",
    "@user",
    "Text\u200Bhere",
    "<i>text</i>",
    "a".repeat(301),
  ])
    assert.equal(anonymous(text), false);
  assert.equal(await publish("first", privateContact), false);
  assert.equal(await publish("first", praise), false);
  assert.equal(await reviewResponse(db, "buyer", "first", 0, critical), false);
  assert.equal(await publish("first", critical), true);
  assert.equal(await publicExcerpt(db, "en"), critical);
  assert.equal(await publicExcerpt(db, "sk"), null);
  assert.equal(await publish("third", "Dobré farby."), true);
  assert.equal(await publish("second", praise), true);
  assert.equal(await publicExcerpt(db, "en"), praise);
  assert.equal(await publicExcerpt(db, "sk"), "Dobré farby.");
  assert.equal(await publish("first", critical), false);
  assert.equal(await withdraw(db, "second", "other"), false);
  assert.equal(await publish("second", null), false);
  assert.equal(await publish("second", null, 1), true);
  assert.equal(await publicExcerpt(db, "en"), null);
  assert.equal(await withdraw(db, "third", "buyer"), true);
  assert.equal(await publicExcerpt(db, "sk"), null);
  assert.equal(await withdraw(db, "third", "buyer"), false);
  assert.equal(await withdraw(db, "fourth", "buyer"), true);
  assert.equal(await publish("fourth", critical), false);
  assert.equal((await reviewQueue(db, "staff", 1)).results.length, 0);
  assert.equal(await waitingReviews(db), 0);
  assert.equal((await lookup()).percent, 5);
});

test("a verified account uses one 5% benefit for eligible prints only, with unchanged fees and atomic retries", async (t) => {
  const { db, order, grant, lookup } = await setup(t);
  await db.batch([order("feedback")]);
  await grant("feedback");
  const award = await lookup();
  await withdraw(db, "feedback", "buyer");
  assert.deepEqual(await lookup(), award);
  const line = (id, cents, perPhoto = true) => ({
    item: { id },
    perPhoto,
    cents,
  });
  const lines = [
    line("print", 110),
    line("set", 900, false),
    line("another", 110),
  ];
  const cart = {
    source: "user",
    userId: "buyer",
    content: { id: "cart", saved: "1", items: lines.map(({ item }) => item) },
  };
  const restore = () =>
    db
      .prepare("UPDATE user SET cart=? WHERE id='buyer'")
      .bind(JSON.stringify(cart.content))
      .run();
  const priced = applyReward(lines, award);
  assert.equal(priced.reward.eligible, 220);
  assert.equal(priced.reward.cents, 11);
  assert.deepEqual(
    priced.lines.map((l) => l.cents),
    [104, 900, 105],
  );
  const snapshot = {
    ...priced,
    checkout: {
      email: "buyer@example.invalid",
      phone: "1234567",
      delivery: "courier",
      address: {},
    },
    total: 1459,
    deliveryFee: 300,
    paymentFee: 50,
  };
  const submit = (data, account = "buyer", bag = cart, key = "key") =>
    commitOrder(db, bag, account, "owner", key, data, [], award);
  await restore();
  assert.equal(await submit(snapshot, "other"), null);
  assert.equal(
    await submit(snapshot, "buyer", {
      ...cart,
      access: { resume: { email: "buyer@example.invalid" } },
    }),
    null,
  );
  for (const value of [
    { percent: 6 },
    { source: "reminder" },
    { reason: "wrong" },
    { eligible: 1120 },
    { cents: 12 },
  ]) {
    assert.equal(
      await submit({ ...snapshot, reward: { ...snapshot.reward, ...value } }),
      null,
    );
  }
  assert.equal(await submit({ ...snapshot, total: 1400 }), null);
  assert.equal(
    await submit({
      ...snapshot,
      lines: priced.lines.map((l) => ({ ...l, galleryDiscountCents: 20 })),
    }),
    null,
  );
  const ineligible = {
    ...snapshot,
    reward: undefined,
    lines: [lines[1]],
    total: 1250,
  };
  assert.ok(await submit(ineligible, "buyer", cart, "excluded"));
  await restore();
  assert.deepEqual(await lookup(), award);
  const accepted = (
    await Promise.all([submit(snapshot), submit(snapshot)])
  ).filter(Boolean);
  assert.equal(accepted.length, 1);
  assert.equal(await lookup(), null);
  assert.equal((await feedbackStatus(db, "feedback", "buyer")).redeemed, 1);
  await restore();
  assert.equal(await submit(snapshot, "buyer", cart, "retry"), null);
});
