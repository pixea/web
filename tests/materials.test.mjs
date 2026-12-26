import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  estimateMaterials,
  materialRecord,
  validRules,
} from "../src/shop/materials.ts";
import { commitOrder } from "../src/shop/submit.ts";

const paper = { name: "Matte", quantity: 1, unit: "sheet", unitCost: 0.4 };
const ink = { name: "Blue", quantity: 0.0025, unit: "L", unitCost: 20 };
const item = {
  id: "prints",
  productId: "sample",
  size: { dimensions: [100, 150] },
  configuration: [{ id: "finish", value: "matte" }],
};
const rules = [
  { ...paper, choices: item.configuration, dimensions: [100, 150] },
  { ...ink, choices: [] },
];

test("estimates add matching rules, distinguish zero and reject invalid quantities and costs", () => {
  assert.deepEqual(estimateMaterials(rules, item, 5), {
    itemId: item.id,
    cents: 225,
    entries: [
      { ...paper, quantity: 5 },
      { ...ink, quantity: 0.0125 },
    ],
  });
  assert.equal(
    estimateMaterials(rules, { ...item, configuration: [] }, 5).cents,
    25,
  );
  assert.equal(estimateMaterials(null, item, 5), null);
  for (const field of ["unitCost", "quantity"]) {
    assert.equal(materialRecord("id", [{ ...paper, [field]: 0 }]).cents, 0);
    for (const n of ["", null, -1, NaN, Infinity, 0.00001])
      assert.equal(materialRecord("id", [{ ...paper, [field]: n }]), null);
  }
  const product = {
    size: { options: [item.size] },
    configuration: [
      { id: "finish", type: "radio-card", options: [{ id: "matte" }] },
    ],
  };
  assert.ok(validRules(product, rules));
  assert.ok(!validRules({ ...product, configuration: [] }, rules));
  assert.ok(!validRules({ ...product, size: { options: [] } }, rules));
});

test("D1 freezes costs separately from accepted item data and rejects concurrent changes", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const product = await db
    .prepare("SELECT * FROM product WHERE id='sample'")
    .first();
  for (const key of ["name", "size", "configuration", "files", "pricing"])
    product[key] = JSON.parse(product[key]);
  const content = {
    id: "cart",
    saved: new Date().toISOString(),
    items: [item],
  };
  await db
    .prepare('INSERT INTO "guest-cart" (id,content) VALUES (?,?)')
    .bind("buyer", JSON.stringify(content))
    .run();
  const snapshot = {
    total: 500,
    lines: [{ item, quantity: 5 }],
    checkout: {
      email: "buyer@example.invalid",
      phone: "1234567",
      delivery: "courier",
      address: {},
    },
  };
  const commit = () =>
    commitOrder(
      db,
      { source: "guest", content },
      "buyer",
      "guest",
      "key",
      snapshot,
      [product],
    );
  await db
    .prepare("UPDATE product SET materialRules=?")
    .bind(JSON.stringify(rules))
    .run();
  assert.equal(await commit(), null);
  product.materialRules = rules;
  const id = await commit();
  assert.ok(id);
  await db.prepare("UPDATE product SET materialRules=NULL").run();
  const order = await db
    .prepare('SELECT * FROM "order" WHERE id=?')
    .bind(id)
    .first();
  assert.deepEqual(JSON.parse(order.materialEstimates), [
    estimateMaterials(rules, item, 5),
  ]);
  assert.equal(order.materialActuals, null);
  assert.deepEqual(JSON.parse(order.snapshot), snapshot);
  assert.deepEqual(JSON.parse(order.items), [item]);
});
