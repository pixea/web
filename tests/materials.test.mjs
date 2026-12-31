import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  estimateMaterials,
  materialRecord,
  materialVariants,
  validRules,
} from "../src/shop/materials.ts";
import { quoteItem } from "../src/utils/pricing.ts";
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

test("the product preview finds gaps beyond page one, including an optional choice left blank", () => {
  const product = {
    size: {
      options: Array.from({ length: 5 }, (_, i) => ({
        dimensions: [100 + i, 150],
      })),
    },
    configuration: [
      {
        id: "finish",
        type: "radio-card",
        options: [{ id: "matte" }, { id: "gloss" }],
      },
      { id: "note", type: "textarea", default: "Sample" },
    ],
  };
  const costs = [
    ...product.size.options
      .slice(0, 4)
      .map(({ dimensions }) => ({ ...ink, dimensions, choices: [] })),
    { ...paper, choices: [{ id: "finish", value: "gloss" }], unitCost: 0 },
  ];
  const { total, variant, missing } = materialVariants(product, costs);
  assert.equal(total, 15);
  assert.deepEqual(missing, [12, 14]);
  assert.deepEqual(variant(14), {
    size: { dimensions: [104, 150] },
    configuration: [
      { id: "finish", value: "" },
      { id: "note", value: "Sample" },
    ],
  });
  assert.equal(
    estimateMaterials(costs, { ...variant(13), id: "sample" }, 5).cents,
    0,
  );
  for (let i = 0; i < total; i++)
    assert.equal(
      estimateMaterials(costs, { ...variant(i), id: "sample" }, 5) === null,
      missing.includes(i),
    );
  const large = materialVariants(
    {
      ...product,
      configuration: Array.from({ length: 8 }, (_, i) => ({
        ...product.configuration[0],
        id: "finish" + i,
      })),
    },
    [],
  );
  assert.equal(large.missing, undefined);
  assert.deepEqual(
    large.variant(large.total - 1).size,
    product.size.options.at(-1),
  );
});

test("the shop examples compare line estimates against the existing independent prices", () => {
  const small = [100, 150];
  const large = [150, 200];
  const prints = [
    { ...paper, dimensions: small, choices: [], unitCost: 0.125 },
    { ...paper, dimensions: large, choices: [], unitCost: 0.25 },
  ];
  const calendar = [
    { ...paper, quantity: 12, unitCost: 0.2, choices: [] },
    { name: "Binding", quantity: 1, unit: "set", unitCost: 1, choices: [] },
  ];
  function compare(dimensions, materialRules, copies, pieces, formula, markup) {
    const product = {
      id: "example",
      status: "active",
      size: { options: [{ dimensions }] },
      configuration: [],
      files: { piecePerFile: !pieces },
      materialRules,
      pricing: { formula },
    };
    const draft = {
      id: "job",
      productId: product.id,
      files: {
        pieces: pieces ?? 1,
        items: copies.map((count, i) => ({ id: String(i), pieces: count })),
      },
    };
    const quote = quoteItem(product, draft);
    const estimate = estimateMaterials(
      materialRules,
      quote.item,
      quote.quantity,
    );
    const sample = quoteItem(
      {
        ...product,
        pricing: { formula: "materialCost + files.totalPieces * " + markup },
      },
      draft,
    );
    return [quote.cents, estimate.cents, sample.cents];
  }
  assert.deepEqual(
    compare(small, prints, [2, 3], null, "files.totalPieces * 0.6", 0.48),
    [300, 63, 303],
  );
  assert.deepEqual(
    compare(large, prints, [2, 3], null, "files.totalPieces * 0.9", 0.65),
    [450, 125, 450],
  );
  assert.deepEqual(
    compare(
      large,
      calendar,
      Array(12).fill(1),
      2,
      "files.totalPieces * 10",
      6.6,
    ),
    [2000, 680, 2000],
  );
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
  // The immutable snapshot holds the full item. Legacy orders keep their items column.
  assert.deepEqual(JSON.parse(order.items), []);
  assert.deepEqual(JSON.parse(order.snapshot).lines[0].item, item);
});
