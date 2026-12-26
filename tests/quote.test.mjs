import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteItem } from "../src/utils/pricing.ts";

const print = {
  status: "active",
  id: "print",
  files: { piecePerFile: true },
  size: {
    options: [
      { dimensions: [100, 150], common: true },
      { dimensions: [150, 200] },
    ],
  },
  configuration: [
    {
      id: "finish",
      type: "radio-card",
      required: true,
      default: "matte",
      options: [{ id: "matte", price: { cost: 0.1, margin: 0.2 } }],
    },
  ],
  pricing: {
    formula: "files.totalPieces * (configTotals.cost + configTotals.margin)",
  },
};
function line(...copies) {
  return {
    id: "item",
    productId: print.id,
    files: {
      pieces: 1,
      items: copies.map((pieces, i) => ({ id: String(i), pieces })),
    },
  };
}

test("a quote resolves saved options and defaults without exposing pricing rules", () => {
  const input = line(2, 3);
  const quote = quoteItem(print, {
    ...input,
    price: 99,
    pricing: { formula: "10" },
  });
  assert.equal(quote.ok, true);
  assert.equal(quote.quantity, 5);
  assert.equal(quote.cents, 150);
  assert.equal(quote.item.pricing, undefined);
  assert.deepEqual(quote.item.size.dimensions, [100, 150]);
  assert.deepEqual(quote.item.configuration, [
    { id: "finish", value: "matte" },
  ]);
  assert.deepEqual(quoteItem(print, quote.item), quote);
  assert.deepEqual(
    quoteItem(print, { ...input, size: { dimensions: [150, 200] } }).item.size
      .dimensions,
    [150, 200],
  );
  assert.equal(
    quoteItem({ ...print, status: "draft" }, quote.item).error,
    "product",
  );
  assert.equal(
    quoteItem(
      { ...print, pricing: { formula: "files.totalPieces * 0.6" } },
      quote.item,
    ).cents,
    300,
  );
});

test("copies follow the original, composite products count sets and rounded prices use cents", () => {
  for (const input of [line(1, 1, 1, 1, 1), line(5), line(2, 3)])
    assert.equal(quoteItem(print, input).cents, 150);
  const input = line(4, 3);
  input.files.items.reverse();
  assert.equal(quoteItem(print, input).quantity, 7);
  assert.equal(quoteItem(print, input).cents, 210);
  input.files.pieces = 2;
  const composite = quoteItem(
    { ...print, files: { piecePerFile: false } },
    input,
  );
  assert.equal(composite.cents, 60);
  assert.equal(composite.quantity, 2);
  assert.equal(
    quoteItem({ ...print, pricing: { formula: "files.count + 0.005" } }, input)
      .cents,
    201,
  );
  assert.equal(
    quoteItem({ ...print, pricing: { formula: "1.005" } }, input).cents,
    101,
  );
});

test("reject unavailable choices, bad counts, unresolved uploads and missing prices", () => {
  const input = line(1);
  for (const count of [0, -1, 1.5, 1000, NaN, "1"]) {
    assert.equal(quoteItem(print, line(count)).error, "copies");
    assert.equal(
      quoteItem(print, { ...input, files: { ...input.files, pieces: count } })
        .error,
      "copies",
    );
  }
  assert.equal(quoteItem(print, line()).error, "photos");
  assert.equal(
    quoteItem({ ...print, files: { min: 2 } }, input).error,
    "photos",
  );
  assert.equal(
    quoteItem({ ...print, files: { max: 1 } }, line(1, 1)).error,
    "photos",
  );
  assert.equal(
    quoteItem(print, { ...input, pendingUploads: [{ id: "pending" }] }).error,
    "upload",
  );
  assert.equal(
    quoteItem(print, { ...input, size: { dimensions: [1, 1] } }).error,
    "size",
  );
  for (const value of ["", "unknown"])
    assert.equal(
      quoteItem(print, { ...input, configuration: [{ id: "finish", value }] })
        .error,
      "configuration",
    );
  for (const formula of [
    undefined,
    "",
    "invalid + 1",
    "1/0",
    "-1",
    "0",
    "0.001",
    "0.3 +",
  ])
    assert.equal(
      quoteItem({ ...print, pricing: { formula } }, input).error,
      "price",
    );
});

test("the total formula can explicitly require known materials without affecting standalone prices", () => {
  const product = {
    ...print,
    pricing: { formula: "materialCost + 2" },
    materialRules: [
      {
        name: "Paper",
        unit: "sheet",
        quantity: 1,
        unitCost: 0.125,
        dimensions: [100, 150],
        choices: [{ id: "finish", value: "matte" }],
      },
    ],
  };
  const draft = line(2, 3);
  const quote = quoteItem(product, draft);
  assert.equal(quote.cents, 263);
  assert.doesNotMatch(JSON.stringify(quote), /material|sheet|0\.125/);
  const other = { ...draft, size: { dimensions: [150, 200] } };
  assert.equal(quoteItem(product, other).error, "price");
  assert.equal(quoteItem(print, other).cents, 150);
  assert.equal(
    quoteItem({ ...product, materialRules: null }, draft).error,
    "price",
  );
  const set = { ...draft, files: { ...draft.files, pieces: 2 } };
  assert.equal(
    quoteItem({ ...product, files: { piecePerFile: false } }, set).cents,
    225,
  );
  product.materialRules[0].unitCost = 0;
  assert.equal(quoteItem(product, draft).cents, 200);
  product.materialRules[0].choices[0].value = "gloss";
  assert.equal(quoteItem(product, draft).error, "price");
});
