import test from "node:test";
import assert from "node:assert/strict";
import { prepare, selection } from "../src/shop/instructions/plan.ts";
import { payload, readResult } from "../src/shop/instructions/interpret.ts";
import { orderModel } from "../src/shop/instructions/model.ts";

test("the order model defaults to Luna and accepts a deliberate override", () => {
  assert.equal(orderModel(), "gpt-6-luna");
  assert.equal(orderModel("  "), "gpt-6-luna");
  assert.equal(orderModel(" gpt-6.2-sol "), "gpt-6.2-sol");
});

const print = {
  product: "paper",
  size: [100, 150],
  options: [{ id: "finish", value: "matte" }],
  each: 1,
  landscape: 2,
  portrait: null,
  budget: 26000,
};
const product = {
  id: "paper",
  status: "active",
  name: { sk: "Fotografia", en: "Print" },
  files: { piecePerFile: true },
  pricing: { formula: "files.totalPieces * 2" },
  size: { options: [{ dimensions: [100, 150] }] },
  configuration: [
    {
      type: "radio-card",
      name: { sk: "Povrch", en: "Finish" },
      id: "finish",
      required: true,
      options: [
        {
          name: { sk: "Matný", en: "Matte" },
          id: "matte",
          price: { cost: 5, margin: 20 },
        },
      ],
    },
  ],
};
const item = {
  id: "line",
  productId: "paper",
  comment: "not model input",
  files: {
    items: Array.from({ length: 80 }, (_, i) => ({
      id: String(i),
      s3Key: "private-object-" + i,
      name: "private.jpg",
      metadata: {
        width: i < 50 ? 1800 : 1200,
        height: i < 50 ? 1200 : 1800,
        gps: "private",
        studio: "lab",
      },
    })),
  },
};
test("80 originals, 50 landscape doubles, precise quote and preserved comment", () => {
  const { quote } = prepare(product, item, print);
  assert.equal(quote.quantity, 130);
  assert.equal(quote.cents, 26000);
  assert.equal(quote.item.comment, item.comment);
  assert.deepEqual(
    quote.item.files.items.map((f) => f.id),
    selection(item),
  );
  assert.equal(quote.item.files.items[49].pieces, 2);
  assert.equal(quote.item.files.items[50].pieces, 1);
  assert.equal(item.files.items[0].pieces, undefined);
});
test("unsupported plans cannot change the product, price or options", () => {
  for (const patch of [
    { budget: 25999 },
    { product: "other" },
    { size: [200, 300] },
    { options: [{ id: "finish", value: "unknown" }] },
    { options: [] },
    { options: [...print.options, ...print.options] },
    { each: 0 },
    { landscape: 1000 },
  ]) {
    assert.equal(prepare(product, item, { ...print, ...patch }), undefined);
  }
  assert.equal(
    prepare(product, { ...item, pendingUploads: [{ id: "pending" }] }, print),
    undefined,
  );
  assert.equal(
    prepare(product, { ...item, files: { items: [{ id: "1" }] } }, print),
    undefined,
  );
  assert.equal(
    prepare({ ...product, status: "draft" }, item, print),
    undefined,
  );
});
test("a submitted sentence sends only public options and aggregate geometry", () => {
  const order = selection(item);
  const partial = {
    ...item,
    uploadOrder: order,
    pendingUploads: item.files.items.slice(18),
    files: { items: item.files.items.slice(0, 18) },
  };
  const sent = payload(
    "test",
    "sk",
    "Z každej jednu, tie na šírku dvakrát",
    partial,
    [product],
  );
  assert.equal(sent.store, false);
  assert.equal(sent.text.format.strict, true);
  const data = JSON.parse(sent.input);
  assert.deepEqual(data.geometry, {
    landscape: 18,
    portrait: 0,
    square: 0,
    unknown: 62,
  });
  assert.equal(data.count, 80);
  assert.equal(data.request, "Z každej jednu, tie na šírku dvakrát");
  assert.doesNotMatch(
    sent.input,
    /private|metadata|gps|s3Key|filename|not model|cost|margin|formula|studio|\.jpg/,
  );
});
test("malformed, incomplete and refused results never become settings", () => {
  const output = (text) => ({
    status: "completed",
    output: [
      {
        type: "message",
        content: [{ type: "output_text", text: JSON.stringify(text) }],
      },
    ],
  });
  const direct = { kind: "direct", choices: [print] };
  assert.deepEqual(readResult(output(direct)), direct);
  for (const msg of [
    null,
    {},
    { kind: "direct", choices: [] },
    { kind: "direct", choices: [{ ...print, each: -2 }] },
    { ...direct, price: 0 },
  ])
    assert.equal(readResult(output(msg)), undefined);
  assert.equal(
    readResult({ ...output(direct), status: "incomplete" }),
    undefined,
  );
  assert.equal(
    readResult({
      status: "completed",
      output: [{ type: "message", content: [{ type: "refusal" }] }],
    }),
    undefined,
  );
});
