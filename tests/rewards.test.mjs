import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  applyReward,
  checkoutReward,
  consentVersion,
  parsePolicy,
  saveResponse,
} from "../src/shop/rewards.ts";
import { commitOrder } from "../src/shop/submit.ts";

process.env.PIXEA_ENVIRONMENT = "test";

test("reject malformed percentages, modes and thresholds", () => {
  const fixed = { mode: "fixed", rates: "5", minimum: "25.95" };
  const random = { mode: "random", rates: "5, 10", minimum: "25,95" };
  assert.deepEqual(parsePolicy({ mode: "off" }), { minimum: 0, rates: [] });
  assert.deepEqual(parsePolicy(fixed), { minimum: 2595, rates: [5] });
  assert.deepEqual(parsePolicy(random), { minimum: 2595, rates: [5, 10] });
  for (const rates of ["0", "-1", "1.1", "100", "99x", "", "5,5", "5,10"])
    assert.equal(parsePolicy({ ...fixed, rates }), undefined);
  for (const rates of ["0,1", "1", "1,1", "5,,10", "5,100"])
    assert.equal(parsePolicy({ ...random, rates }), undefined);
  for (const minimum of ["", "1.003", "NaN", "-1", "1e2"])
    assert.equal(parsePolicy({ ...fixed, minimum }), undefined);
});

test("use eligible product revenue only, rounding once over the mixed order", () => {
  const award = { orderId: "eligible", percent: 10 };
  const a = { perPhoto: true, item: { id: "a" }, cents: 105 };
  const b = { perPhoto: true, item: { id: "b" }, cents: 105 };
  const c = { item: { id: "c" }, cents: 3000, galleryDiscountCents: 1000 };
  assert.deepEqual(applyReward([c], award), { lines: [c] });
  assert.deepEqual(applyReward([a], null), { lines: [a] });
  assert.deepEqual(applyReward([a, c, b], award), { lines: [a, c, b] });
  const result = applyReward([a, b], award);
  assert.deepEqual(result.reward, {
    percent: 10,
    eligible: 210,
    cents: 21,
    source: "feedback",
    reason: "order-feedback",
  });
  assert.deepEqual(
    result.lines.map((line) => line.cents),
    [94, 95],
  );
  assert.equal(result.lines[0].item.price, 0.94);
  assert.equal(a.cents, 105);
});

test("feedback grants a single immutable outcome at the fee-inclusive threshold", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db
    .prepare(
      `INSERT INTO "user"(id,email,emailVerified) VALUES
 ('buyer','buyer@example.invalid',1),('other','other@example.invalid',1),('pending','pending@example.invalid',null)`,
    )
    .run();
  const fixture =
    db.prepare(`INSERT INTO "order"(id,email,total,status,snapshot)
 VALUES (?,?,?,'delivered','{"deliveryFee":300}')`);
  const order = (id, total = 2500, email = "buyer") =>
    fixture.bind(id, email + "@example.invalid", total);
  await db.batch([
    order("disabled"),
    order("low", 2499),
    order("at"),
    order("above", 2501),
    order("random1"),
    order("random2"),
    order("pending", 2500, "pending"),
    order("race"),
  ]);
  const submit = (id, draw = 0.99, buyer = "buyer") =>
    saveResponse(
      db,
      id,
      buyer,
      "Paper was damaged",
      { version: consentVersion(), locale: "en" },
      draw,
    );
  const outcome = (id) =>
    db
      .prepare("SELECT percent FROM feedback WHERE orderId=?")
      .bind(id)
      .first("percent");
  await submit("disabled");
  assert.equal(await outcome("disabled"), null);
  await db
    .prepare(
      "INSERT INTO feedbackPolicy (id,revision,rates,minimum) VALUES (1,1,'[5]',2500)",
    )
    .run();
  assert.equal(await submit("at", 0, "other"), false);
  assert.equal(await submit("pending", 0, "pending"), false);
  for (const id of ["low", "at", "above"]) assert.ok(await submit(id));
  assert.equal(await outcome("low"), null);
  assert.equal(await outcome("at"), 5);
  assert.equal(await outcome("above"), 5);
  await db.prepare("UPDATE feedbackPolicy SET rates='[10,15]'").run();
  await submit("random1", 0);
  await submit("random2");
  assert.equal(await outcome("random1"), 10);
  assert.equal(await outcome("random2"), 15);
  const results = await Promise.all([submit("race", 0), submit("race")]);
  assert.equal(results.filter(Boolean).length, 1);
  const first = await outcome("race");
  assert.ok([10, 15].includes(first));
  await db.prepare("UPDATE feedbackPolicy SET rates='[]'").run();
  for (const id of ["race", "disabled", "at"])
    assert.equal(await submit(id), false);
  assert.equal(await outcome("race"), first);
  assert.equal(await outcome("at"), 5);
  assert.equal(await outcome("disabled"), null);
});

test("D1 redeems once, rolls back failures and requires review if a higher award appears", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const product = await db.prepare("SELECT * FROM product").first();
  for (const key of ["name", "size", "configuration", "files", "pricing"])
    product[key] = JSON.parse(product[key]);
  const lines = [
    {
      perPhoto: true,
      item: { id: "item", productId: "sample" },
      cents: 1000,
      quantity: 1,
    },
  ];
  const cart = {
    source: "user",
    userId: "buyer",
    content: { id: "cart", saved: "1", items: lines.map((line) => line.item) },
  };
  const address = {
    email: "buyer@example.invalid",
    phone: "1234567",
    delivery: "courier",
    address: {},
  };
  await db
    .prepare(
      `INSERT INTO "user" (id,emailVerified,cart) VALUES ('buyer',1,?),('other',1,null)`,
    )
    .bind(JSON.stringify(cart.content))
    .run();
  async function grant(id, percent, user = "buyer") {
    await db
      .prepare(
        `INSERT INTO "order"(id,email) VALUES (?,'buyer@example.invalid')`,
      )
      .bind(id)
      .run();
    await db
      .prepare(
        "INSERT INTO feedback(orderId,response,userId,percent) VALUES (?,'No',?,?)",
      )
      .bind(id, user, percent)
      .run();
    await db
      .prepare(
        "INSERT INTO feedbackPublication(orderId,locale,permissionVersion) VALUES(?, 'en', ?)",
      )
      .bind(id, consentVersion())
      .run();
  }
  await grant("five", 5);
  await grant("twenty", 20, "other");
  const lookup = () => db.prepare(checkoutReward()).bind("buyer").first();
  function commit(award, key = "key", items = lines) {
    const priced = applyReward(items, award);
    const snapshot = {
      checkout: address,
      deliveryFee: 250,
      paymentFee: 0,
      total: 1250 - (priced.reward?.cents ?? 0),
      ...priced,
    };
    return commitOrder(
      db,
      cart,
      "buyer",
      "owner",
      key,
      snapshot,
      [product],
      award,
    );
  }
  const first = await lookup();
  assert.equal(first.percent, 5);
  await grant("ten", 10);
  assert.equal(await commit(first), null);
  const best = await lookup();
  assert.equal(best.percent, 10);
  await db
    .prepare(
      "CREATE TRIGGER stop_mail BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT,'offline'); END",
    )
    .run();
  await assert.rejects(commit(best), /offline/);
  await db.prepare("DROP TRIGGER stop_mail").run();
  assert.deepEqual(await lookup(), best);
  const concurrent = await Promise.all([commit(best), commit(best)]);
  assert.equal(concurrent.filter(Boolean).length, 1);
  const accepted = concurrent.find(Boolean);
  assert.equal(await commit(best), null);
  assert.equal(
    await db
      .prepare("SELECT redeemedBy FROM feedback WHERE orderId='ten'")
      .first("redeemedBy"),
    accepted,
  );
  assert.equal(await db.prepare("SELECT count(*) n FROM outbox").first("n"), 2);
  assert.deepEqual(await lookup(), first);
  await db
    .prepare("UPDATE user SET cart=? WHERE id='buyer'")
    .bind(JSON.stringify(cart.content))
    .run();
  assert.ok(
    await commit(first, "excluded", [
      { ...lines[0], galleryDiscountCents: 150 },
    ]),
  );
  assert.deepEqual(await lookup(), first);
});
