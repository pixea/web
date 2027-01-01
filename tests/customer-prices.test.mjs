import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  agreementLine,
  customerPrices,
  priceExample,
  savePrice,
} from "../src/shop/customer-prices.ts";
import { applyDiscount } from "../src/shop/discounts.ts";
import {
  saveResponse,
  bestReward,
  publicationVersion,
} from "../src/shop/rewards.ts";
import { commitOrder } from "../src/shop/submit.ts";
import { quoteItem } from "../src/utils/pricing.ts";

const standard = {
  id: "sample",
  status: "active",
  name: { en: "Print", sk: "Fotografia" },
  configuration: [
    {
      type: "radio-card",
      id: "finish",
      required: true,
      options: ["m", "g"].map((id) => ({ id, price: { cost: 0, margin: 0 } })),
    },
  ],
  size: { options: [{ dimensions: [100, 150] }, { dimensions: [130, 180] }] },
  files: { piecePerFile: true },
  pricing: { formula: "files.totalPieces * 20" },
  materialRules: [
    {
      name: "Paper",
      unit: "sheets",
      quantity: 1,
      unitCost: 12,
      dimensions: [100, 150],
      choices: [{ id: "finish", value: "m" }],
    },
  ],
};
const offer = (prices) => ({
  source: "customer",
  reason: "agreed-price",
  prices,
});
const price = (productId, percent) => ({ productId, percent, revision: "1" });
const item = (id, pieces = 1) => ({
  id,
  productId: "sample",
  files: {
    pieces,
    items: [
      {
        id,
        s3Key: "test/" + id,
        name: "print.jpg",
        size: 1,
        hasThumbnail: false,
      },
    ],
  },
});

test("customer agreements reduce the configured selling price even for missing, zero, or higher estimated costs", () => {
  assert.deepEqual(priceExample(standard, 0, ["m"], 5, 50), {
    gross: 10000,
    cost: 6000,
    net: 5000,
  });
  assert.deepEqual(priceExample(standard, 0, ["m"], 5, 40), {
    gross: 10000,
    cost: 6000,
    net: 6000,
  });
  assert.deepEqual(priceExample(standard, 0, ["g"], 5, 10), {
    gross: 10000,
    cost: undefined,
    net: 9000,
  });
  assert.deepEqual(priceExample(standard, 1, ["m"], 3, 10), {
    gross: 6000,
    cost: undefined,
    net: 5400,
  });
  const free = {
    ...standard,
    materialRules: [{ ...standard.materialRules[0], unitCost: 0 }],
  };
  assert.deepEqual(priceExample(free, 0, ["m"], 2, 10), {
    gross: 4000,
    cost: 0,
    net: 3600,
  });
  for (const unitCost of [20, 25]) {
    const atLoss = {
      ...standard,
      materialRules: [{ ...standard.materialRules[0], unitCost }],
    };
    assert.deepEqual(priceExample(atLoss, 0, ["m"], 5, 50), {
      gross: 10000,
      cost: unitCost * 500,
      net: 5000,
    });
  }
  const priced = {
    ...standard,
    pricing: { formula: "materialCost + files.totalPieces * 2" },
  };
  assert.deepEqual(priceExample(priced, 0, ["m"], 5, 10), {
    gross: 7000,
    cost: 6000,
    net: 6300,
  });
  assert.equal(priceExample(priced, 0, ["g"], 5, 10).gross, undefined);
  assert.equal(priceExample(standard, 0, ["m"], 0, 10), undefined);
});

test("customer prices round across repeated product lines with separate percentages and no stacking", () => {
  const lines = [
    { item: item("first"), cents: 105 },
    { item: { id: "set", productId: "set" }, cents: 600, perPhoto: false },
    { item: item("second"), cents: 105 },
    { item: { id: "other", productId: "other" }, cents: 900 },
  ];
  const prices = [price("sample", 10), price("set", 20)];
  const result = applyDiscount(lines, offer(prices));
  assert.deepEqual(
    result.lines.map((line) => line.cents),
    [94, 480, 95, 900],
  );
  assert.deepEqual(result.reward, {
    source: "customer",
    reason: "agreed-price",
    eligible: 810,
    cents: 141,
  });
  assert.equal(applyDiscount(lines, offer([prices[1]])).reward.percent, 20);
  assert.equal(applyDiscount(result.lines, offer(prices)).reward, undefined);
  assert.equal(
    applyDiscount(
      [...lines, { ...lines[0], galleryDiscountCents: 100 }],
      offer(prices),
    ).reward,
    undefined,
  );
  const product = {
    ...standard,
    configuration: [],
    size: { options: [standard.size.options[0]] },
    pricing: { formula: "1.05" },
  };
  assert.equal(
    agreementLine(
      product,
      lines[2].item,
      lines.map((l) => l.item),
      105,
      10,
    ),
    95,
  );
  assert.equal(lines[0].cents, 105);
});

test("D1 prices require staff and a verified account, stale revisions fail and an unused feedback award survives", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const content = { id: "cart", saved: "1", items: [item("a", 5)] };
  await db
    .prepare(
      `INSERT INTO user(id,email,emailVerified,roles,cart) VALUES
    ('staff','staff@example.invalid',1,json_array('customer','admin'),NULL),
    ('buyer','buyer@example.invalid',1,json_array('customer'),?),
    ('other','other@example.invalid',1,json_array('customer'),NULL),
    ('pending','pending@example.invalid',NULL,json_array('customer'),NULL)`,
    )
    .bind(JSON.stringify(content))
    .run();
  const save = (
    percent,
    revision = null,
    actor = "staff",
    user = "buyer",
    product = "sample",
  ) => savePrice(db, actor, user, product, revision, percent);
  const lookup = (user = "buyer") => customerPrices(db, user, content.items);
  for (const percentage of [0, -5, 1.5, 100, NaN])
    assert.equal(await save(percentage), false);
  assert.equal(await save(5, null, "other"), false);
  assert.equal(await save(5, null, "staff", "pending"), false);
  assert.equal(await save(5, null, "staff", "buyer", "unknown"), false);
  assert.equal(await save(10), true);
  assert.equal(await save(20), false);
  assert.deepEqual(await lookup("other"), []);
  await db
    .prepare(
      `INSERT INTO "order"(id,email,status,userId,snapshot,total)
    VALUES('prior','buyer@example.invalid','delivered','buyer','{}',900)`,
    )
    .run();
  await saveResponse(db, "prior", "buyer", "Too dark", {
    locale: "en",
    version: publicationVersion,
  });
  const award = await db.prepare(bestReward).bind("buyer").first();
  assert.equal(award.percent, 5);
  const product = await db
    .prepare("SELECT * FROM product WHERE id='sample'")
    .first();
  for (const key of ["name", "size", "configuration", "files", "pricing"])
    product[key] = JSON.parse(product[key]);
  const cart = { source: "user", userId: "buyer", content };
  const line = quoteItem(product, content.items[0]);
  const build = (prices) => {
    const priced = applyDiscount([line], offer(prices));
    return {
      checkout: {
        email: "buyer@example.invalid",
        phone: "1234567",
        delivery: "courier",
        address: {},
      },
      deliveryFee: 350,
      paymentFee: 120,
      total: priced.lines[0].cents + 470,
      ...priced,
    };
  };
  const submit = (
    prices,
    snapshot = build(prices),
    account = "buyer",
    bag = cart,
    feedback = null,
  ) =>
    commitOrder(
      db,
      bag,
      account,
      "owner",
      "quote",
      snapshot,
      [product],
      feedback,
      prices,
    );
  const first = await lookup();
  assert.equal(await submit([], build(first)), null);
  assert.equal(await submit(first, build(first), "other"), null);
  assert.equal(
    await submit(first, build(first), "buyer", {
      ...cart,
      access: { resume: { email: "buyer@example.invalid" } },
    }),
    null,
  );
  assert.equal(await submit(first, build(first), "buyer", cart, award), null);
  assert.equal(await save(20, first[0].revision), true);
  assert.equal(await submit(first), null);
  assert.equal(await save(null, first[0].revision), false);
  const current = await lookup();
  const summary = build(current);
  assert.equal(summary.total, 1270);
  assert.equal(await submit(current, { ...summary, total: 999 }), null);
  assert.equal(
    await submit(current, {
      ...summary,
      reward: { ...summary.reward, percent: 10 },
    }),
    null,
  );
  const id = await submit(current);
  assert.ok(id);
  assert.equal(await submit(current), null);
  assert.deepEqual(await db.prepare(bestReward).bind("buyer").first(), award);
  assert.equal(await save(null, current[0].revision), true);
  assert.deepEqual(await lookup(), []);
  const accepted = await db
    .prepare('SELECT * FROM "order" WHERE id=?')
    .bind(id)
    .first();
  assert.equal(accepted.total, 1270);
  assert.equal(JSON.parse(accepted.snapshot).lines[0].customerPercent, 20);
  assert.doesNotMatch(
    accepted.snapshot,
    /revision|unitCost|materialRules|changedBy/,
  );
});
