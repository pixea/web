import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  pricedBySize,
  priceBySize,
  productGaps,
  scalePrices,
  unitPrice,
} from "../src/shop/products/prices.ts";
import { arrange, productSales } from "../src/shop/products/order.ts";
import { quoteItem, startingPrice } from "../src/utils/pricing.ts";

const product = {
  id: "p",
  status: "draft",
  name: { sk: "Foto", en: "Photo" },
  slug: { sk: "foto", en: "photo" },
  description: { sk: "a", en: "b" },
  image: "photo.jpg",
  files: { piecePerFile: true, min: 2 },
  size: {
    options: [
      { dimensions: [100, 100], common: true },
      { dimensions: [200, 100] },
    ],
  },
  configuration: [
    {
      id: "paper",
      type: "radio-card",
      required: true,
      name: { sk: "Papier", en: "Paper" },
      options: [
        { id: "a", name: {}, price: { type: "fixed", cost: 0.1, margin: 0.2 } },
        { id: "b", name: {}, price: { type: "fixed", cost: 0.3, margin: 0.7 } },
      ],
    },
  ],
  pricing: {
    formula:
      "files.totalPieces * (size.area + configTotals.cost + configTotals.margin)",
  },
  materialRules: [
    { name: "x", unit: "ks", quantity: 1, unitCost: 0.5, choices: [] },
  ],
};

test("a price per size starts from today's price and keeps extra charges", () => {
  assert.deepEqual(unitPrice(product, 0), { cents: 130, cost: 50 });
  const table = { ...product, ...priceBySize(product) };
  assert.ok(!pricedBySize(product) && pricedBySize(table));
  assert.deepEqual(
    table.size.options.map(({ price }) => price),
    [1, 2],
  );
  assert.equal(unitPrice(table, 0).cents, 130);
  const order = (value) =>
    quoteItem(
      { ...table, status: "active" },
      {
        id: "i",
        productId: "p",
        size: { dimensions: [200, 100] },
        configuration: [{ id: "paper", value }],
        files: {
          pieces: 2,
          items: [1, 2].map((id) => ({ id: String(id), s3Key: "", size: 1 })),
        },
      },
    ).cents;
  assert.equal(order("a"), 920);
  assert.equal(order("b"), 1200);

  assert.equal(scalePrices(table, 10).size.options[1].price, 2.2);
  assert.equal(
    unitPrice({ ...product, ...scalePrices(product, 10) }, 0).cents,
    143,
  );
  // A size without a price cannot be sold by accident for nothing.
  const open = structuredClone(table);
  delete open.size.options[1].price;
  assert.equal(unitPrice(open, 1).cents, undefined);
  assert.deepEqual(productGaps(open), ["price"]);
  assert.deepEqual(productGaps(table), []);
  assert.deepEqual(
    productGaps({
      ...table,
      image: null,
      materialRules: null,
      description: { sk: "a", en: "" },
    }),
    ["text", "image", "cost"],
  );
  assert.equal(
    startingPrice({
      files: {},
      size: { options: [{ dimensions: [1, 1], price: 0.4 }] },
      pricing: { formula: "files.totalPieces * size.price" },
    }),
    0.4,
  );
});

test("products keep their dragged order and count recent sales", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  for (const id of ["a", "b"])
    await db
      .prepare(
        `INSERT INTO product(id,name,slug,updated) VALUES(?1,'{}',json_object('sk',?1,'en',?1),'v1')`,
      )
      .bind(id)
      .run();
  assert.equal(await arrange(db, ["b", "a"]), true);
  assert.equal(await arrange(db, ["b", "gone"]), false);
  await arrange(db, ["b", "a"]);
  assert.deepEqual(
    (
      await db
        .prepare("SELECT id,position,updated FROM product ORDER BY id")
        .all()
    ).results,
    [
      { id: "a", position: 1, updated: "v1" },
      { id: "b", position: 0, updated: "v1" },
    ],
  );
  const now = Date.parse("2026-06-30T00:00:00Z");
  const add = (id, created, dimensions, quantity, cancelled = null) =>
    db
      .prepare(
        `INSERT INTO "order"(id,reference,email,total,snapshot,created,cancelledAt) VALUES(?1,?1,'a@example.invalid',1,?2,?3,?4)`,
      )
      .bind(
        id,
        JSON.stringify({
          lines: [
            {
              item: { productId: "a", size: { dimensions } },
              quantity,
              cents: 100,
            },
          ],
        }),
        created,
        cancelled,
      )
      .run();
  await add("1", "2026-06-20T00:00:00Z", [1, 2], 3);
  await add("2", "2026-06-21T00:00:00Z", [3, 4], 5);
  await add("3", "2026-06-21T00:00:00Z", [1, 2], 9, 1);
  await add("4", "2026-05-01T00:00:00Z", [1, 2], 9);
  assert.deepEqual(await productSales(db, 30, now), {
    a: { pieces: 8, cents: 200, size: [3, 4], sizePieces: 5 },
  });
});
