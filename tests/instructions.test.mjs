import test from "node:test";
import assert from "node:assert/strict";
import { prepareOrder } from "../src/shop/instructions/plan.ts";
import {
  forgetFiles,
  mergeRequests,
  numberFile,
  rangeLabel,
  scope,
  selection,
  unusedFiles,
} from "../src/shop/request.ts";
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
  files: [{ from: 1, to: 80, each: 1, landscape: 2, portrait: null }],
};
const all = { from: 1, to: 80, each: 1, landscape: 2, portrait: null };
const order = { items: [print], budget: 26000 };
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
const canvas = {
  ...product,
  id: "canvas",
  name: { sk: "Plátno", en: "Canvas" },
  pricing: { formula: "files.totalPieces * 20" },
  size: { options: [{ dimensions: [400, 600] }] },
  configuration: [],
};
const products = [product, canvas];
const draft = (line, request) =>
  scope({ id: "cart", saved: "", items: [line], request }, line.id);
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
  const { lines, cents } = prepareOrder(products, draft(item), order);
  assert.equal(lines.length, 1);
  const [{ quote }] = lines;
  assert.equal(cents, 26000);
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
    { product: "other" },
    { size: [200, 300] },
    { options: [{ id: "finish", value: "unknown" }] },
    { options: [] },
    { options: [...print.options, ...print.options] },
    { files: [{ ...all, each: 0 }] },
    { files: [{ ...all, landscape: 1000 }] },
    { files: [{ ...all, to: 81 }] },
    { files: [{ ...all, from: 0 }] },
    { files: [{ ...all, from: 9, to: 3 }] },
    // The same file twice in one item is ambiguous.
    { files: [all, { ...all, from: 80 }] },
  ])
    assert.equal(
      prepareOrder(products, draft(item), {
        budget: null,
        items: [{ ...print, ...patch }],
      }),
      undefined,
      JSON.stringify(patch),
    );
  for (const [catalog, line, budget] of [
    [products, item, 25999],
    [products, { ...item, pendingUploads: [{ id: "pending" }] }, null],
    [products, { ...item, files: { items: [{ id: "1" }] } }, null],
    [[{ ...product, status: "draft" }], item, null],
  ])
    assert.equal(
      prepareOrder(catalog, draft(line), { items: [print], budget }),
      undefined,
    );
});

const range = (from, to, each) => ({
  from,
  to,
  each,
  landscape: null,
  portrait: null,
});
const mixed = {
  budget: null,
  items: [
    { ...print, files: [range(1, 2, 2), range(5, 5, 1)] },
    {
      product: "canvas",
      size: [400, 600],
      options: [],
      files: [range(2, 3, 1)],
    },
  ],
};
/** The bag after a prompt, the way the server stores it. */
function described() {
  const line = { ...item, files: { items: item.files.items.slice(0, 5) } };
  const source = draft(line);
  const { lines } = prepareOrder(products, source, mixed);
  const items = lines.map(({ quote }) => quote.item);
  return {
    id: "cart",
    saved: "",
    items,
    request: {
      text: "words",
      files: structuredClone(source.files),
      items: items.map(({ id }) => id),
    },
  };
}
test("one request makes several items by file number and leaves the rest out", () => {
  const cart = described();
  const [prints, wall] = cart.items;
  assert.equal(prints.id, item.id);
  assert.notEqual(wall.id, item.id);
  assert.deepEqual(
    prints.files.items.map((f) => [f.id, f.pieces]),
    [
      ["0", 2],
      ["1", 2],
      ["4", 1],
    ],
  );
  assert.deepEqual(
    wall.files.items.map((f) => f.id),
    ["1", "2"],
  );
  assert.equal(wall.comment, item.comment);
  assert.equal("number" in prints.files.items[0], false);
  assert.deepEqual(
    unusedFiles(cart).map((f) => f.number),
    [4],
  );
});
test("a follow-up keeps the items it matches, with their crops and notes", () => {
  const cart = described();
  const [prints, wall] = cart.items;
  prints.files.items[0].crop = { x: 10, y: 50 };
  prints.comment = "Only the prints";
  const source = scope(cart);
  assert.deepEqual(source.numbers, [1, 2, 3, 4, 5]);
  const { current } = JSON.parse(
    payload("test", "en", "more", source, products).input,
  );
  assert.deepEqual(current[0].files, [
    { from: 1, to: 2, each: 2 },
    { from: 5, to: 5, each: 1 },
  ]);
  assert.doesNotMatch(JSON.stringify(current), /private|prints|crop|s3Key/);
  const { lines } = prepareOrder(products, source, {
    budget: null,
    items: [{ ...mixed.items[1], files: [range(3, 4, 1)] }, mixed.items[0]],
  });
  assert.equal(lines[0].quote.item.id, wall.id);
  assert.equal(lines[1].quote.item.id, prints.id);
  assert.equal(lines[1].quote.item.comment, "Only the prints");
  assert.deepEqual(lines[1].quote.item.files.items[0].crop, { x: 10, y: 50 });
});
test("file numbers never move once customers may have used them", () => {
  const cart = described();
  // File 2 is still on canvas, so removing the prints keeps it.
  const removed = cart.items.shift();
  forgetFiles(
    cart,
    removed.files.items.map((f) => f.id),
  );
  assert.deepEqual(
    cart.request.files.map((f) => f.number),
    [2, 3, 4],
  );
  numberFile(cart, cart.items[0].id, { id: "new" });
  numberFile(cart, "somewhere else", { id: "other" });
  assert.deepEqual(
    cart.request.files.map((f) => f.number),
    [2, 3, 4, 5],
  );
  // New files continue the count, and only they are described next.
  const next = { id: "draft", files: { items: [{ id: "a" }, { id: "b" }] } };
  cart.items.push(next);
  assert.deepEqual(scope(cart, "draft").numbers, [6, 7]);
  // An item of the described order is changed through the whole order.
  assert.equal(scope(cart, cart.items[0].id), undefined);
  cart.items = [];
  forgetFiles(cart, []);
  assert.equal(cart.request, undefined);
});
test("two described bags join without two files sharing a number", () => {
  const { request } = described();
  const joined = mergeRequests(request, { ...request, items: ["account"] });
  assert.deepEqual(
    joined.files.map((f) => f.number),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.ok(joined.items.includes("account"));
  assert.equal(mergeRequests(undefined, request), request);
  assert.equal(rangeLabel([9, 1, 2, 5, 6, 7]), "1, 2, 5–7, 9");
});
test("a submitted sentence sends only public options and aggregate geometry", () => {
  const partial = {
    ...item,
    uploadOrder: selection(item),
    pendingUploads: item.files.items.slice(18),
    files: { items: item.files.items.slice(0, 18) },
  };
  const sent = payload(
    "test",
    "sk",
    "Z každej jednu, tie na šírku dvakrát",
    draft(partial),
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
  assert.deepEqual(data.files, [[1, 80]]);
  assert.equal(data.current, undefined);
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
  const direct = { kind: "direct", choices: [order] };
  assert.deepEqual(readResult(output(direct)), direct);
  for (const msg of [
    null,
    {},
    { kind: "direct", choices: [] },
    { kind: "direct", choices: [{ ...order, items: [] }] },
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
