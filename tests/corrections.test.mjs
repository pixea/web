import { test } from "node:test";
import assert from "node:assert/strict";
import {
  changes,
  priceChange,
  draft,
} from "../src/shop/corrections/compare.ts";

const original = {
  checkout: {
    phone: "+421900000000",
    email: "example@example.invalid",
    payment: "transfer",
    delivery: "courier",
  },
  deliveryFee: 0,
  paymentFee: 0,
  destination: "Bratislava",
  total: 3000,
  lines: [
    {
      item: {
        id: "prints",
        productId: "sample",
        size: { dimensions: [100, 150] },
        files: {
          items: Array.from({ length: 100 }, (_, index) => ({
            id: String(index),
            name: "photo-" + (index + 1) + ".jpg",
            s3Key: "original/" + index,
            pieces: 1,
          })),
        },
      },
      perPhoto: true,
      name: { en: "Print", sk: "Fotka" },
      options: { en: ["Glossy"], sk: ["Lesklý"] },
      quantity: 100,
      cents: 3000,
    },
  ],
};

test("a replacement, approval and unrequested quantity change among 100 photos stay distinct", () => {
  const edited = structuredClone(original);
  const line = edited.lines[0];
  const files = line.item.files.items;
  files[1].s3Key = "replacement";
  files[49].pieces = 2;
  line.cents = edited.total = 3030;
  line.quantity++;
  const delta = changes(original, edited, "en");
  assert.deepEqual(
    delta.map((entry) => [entry.field, entry.photo]),
    [
      ["replaced", "1"],
      ["copies", "49"],
      ["prints", undefined],
      ["lineTotal", undefined],
    ],
  );
  assert.equal(delta[0].before, delta[0].after);
  assert.deepEqual(changes(original, original, "sk"), []);
});

test("proposal prices compare the two totals in cents without charging the customer", () => {
  assert.equal(priceChange(3000, 3110, "en"), "+€1.10");
  assert.equal(priceChange(3000, 2600, "en"), "-€4.00");
  assert.equal(priceChange(3000, 3000, "en"), "€0.00");
  assert.equal(priceChange(3000, 3001, "sk"), "+0,01\u00a0€");
  assert.equal(priceChange(3000, 2999, "sk"), "-0,01\u00a0€");
  assert.equal(priceChange(3000, 3000, "sk"), "0,00\u00a0€");
});

test("photo additions, deletions, options and automatic consequences stay visible", () => {
  const edited = structuredClone(original);
  edited.checkout = {
    ...edited.checkout,
    email: "new@example.invalid",
    phone: "+421 911 000 000",
    payment: "collection",
    delivery: "zbox",
  };
  edited.destination = "Z001";
  edited.deliveryFee = 250;
  edited.paymentFee = 120;
  const line = edited.lines[0];
  line.options.sk = ["Matný"];
  line.item.size.dimensions = [150, 200];
  line.item.files.items.splice(2, 1, {
    id: "new",
    name: "new.jpg",
    s3Key: "replacement",
    pieces: 1,
  });
  assert.deepEqual(
    changes(original, edited, "sk").map((change) => change.field),
    [
      "email",
      "phone",
      "delivery",
      "payment",
      "destination",
      "deliveryFee",
      "paymentFee",
      "size",
      "options",
      "removed",
      "copies",
      "added",
      "copies",
    ],
  );
});

test("compare the effective copies, preserve print comments, and clear reverted edits", () => {
  const accepted = structuredClone(original);
  const item = accepted.lines[0].item;
  item.comment = "Pack separately.";
  item.files.pieces = 3;
  delete item.files.items[0].pieces;
  const edited = structuredClone(accepted);
  const current = edited.lines[0].item;
  current.files.items[0].pieces = 3;
  assert.deepEqual(changes(accepted, edited, "en"), []);
  assert.equal(draft(edited).items[0].comment, item.comment);
  current.comment = "Pack together.";
  current.files.items[0].pieces = 5;
  assert.deepEqual(
    changes(accepted, edited, "sk").map(({ field, before, after }) => [
      field,
      before,
      after,
    ]),
    [
      ["comment", "Pack separately.", "Pack together."],
      ["copies", 3, 5],
    ],
  );
  delete current.comment;
  assert.equal(draft(edited).items[0].comment, "");
  assert.equal(changes(accepted, edited, "en")[0].after, "");
  current.comment = item.comment;
  delete current.files.items[0].pieces;
  assert.deepEqual(changes(accepted, edited, "en"), []);
});
