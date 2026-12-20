import { quantityLabel } from "../src/shop/labels";
import { test } from "node:test";
import assert from "node:assert/strict";
import { decode } from "bysquare/pay";
import type { Product } from "../src/db/schema";
import { choicesSchema, copies, productSchema } from "../src/db/validation";
import { quote, margin, publicQuote, reducedPrice } from "../src/shop/pricing";
import { checkoutSchema, rewardFor, totals } from "../src/shop/model";
import { payCode } from "../src/shop/payment";

const name = { en: "Print", sk: "Tlač" };
const product: Product = {
  id: "p",
  created: "",
  updated: "",
  image: null,
  ...productSchema.parse({
    name,
    slug: name,
    description: name,
    status: "active",
    files: { piecePerFile: true },
    size: {
      options: [
        { dimensions: [200, 300] },
        { dimensions: [100, 150], common: true },
      ],
    },
    configuration: [
      {
        type: "radio-card",
        id: "paper",
        name,
        default: "matte",
        required: true,
        options: ["matte", "gloss"].map((id, i) => ({
          id,
          name,
          price: { type: "per-piece", cost: 0.1 + i * 0.1, margin: 0.1 },
        })),
      },
    ],
    pricing: { formula: "files.totalPieces * (configTotals.cost + 0.4)" },
    materials: [
      { name: "Paper", unit: "m2", quantity: 1, basis: "m2", unitCost: 4 },
      {
        name: "Finish",
        unit: "pcs",
        quantity: 1,
        unitCost: 0.05,
        option: "paper=gloss",
      },
    ],
  }),
};
const make = (...counts: number[]) =>
  choicesSchema.parse({
    productId: "p",
    files: {
      items: counts.map((pieces) => ({
        name: "photo",
        hasThumbnail: true,
        s3Key: "test/file",
        id: crypto.randomUUID(),
        size: 123,
        pieces,
      })),
    },
  });
test("one of each, five copies and different copy counts agree", () => {
  for (const item of [make(1, 1, 1, 1, 1), make(5), make(2, 3)]) {
    const q = quote(product, item);
    assert.equal(q.totalPieces, 5);
    assert.equal(q.price, 250);
    assert.equal(q.estimated, 30);
    assert.equal(q.ready, true);
    assert.deepEqual(q.item.size?.dimensions, [100, 150]);
    assert.equal(q.item.configuration[0].value, "matte");
    assert.deepEqual(quote(product, q.item), q);
    for (const key of [
      "materials",
      "estimated",
      "standard",
      "base",
      "cost",
      "margin",
      "pricing",
    ])
      assert.ok(!(key in publicQuote(q)));
  }
  assert.equal(quote(product, make(4, 3)).price, 350);
});
test("saved selections replace defaults, invalid sizes and options prevent checkout", () => {
  const item = make(2, 3);
  item.configuration = [{ id: "paper", value: "gloss" }];
  const q = quote(product, item);
  assert.equal(q.estimated, 55);
  assert.equal(q.price, 300);
  item.size = { dimensions: [8, 9] };
  assert.equal(quote(product, item).ready, false);
  delete item.size;
  item.configuration[0].value = "bogus";
  assert.equal(quote(product, item).ready, false);
  for (const n of [-1, 0, 1.5, 1000])
    assert.equal(copies.safeParse(n).success, false);
});
test("composite products charge once per set and retain the original files", () => {
  const item = make(2, 3);
  item.files.pieces = 2;
  const q = quote({ ...product, files: { piecePerFile: false } }, item);
  assert.equal(q.totalPieces, 2);
  assert.equal(q.price, 100);
  assert.equal(q.item.files.items.length, 2);
});
test("cost + margin supports preferential prices and never discounts below cost", () => {
  const pricing = {
    baseCostFormula: "materialCost",
    marginFormula: "files.totalPieces * 0.2",
  };
  const q = quote({ ...product, pricing }, make(2, 3), 50);
  assert.equal(q.base, 30);
  assert.equal(q.standard, 130);
  assert.equal(q.price, 80);
  assert.equal(reducedPrice(10000, 6000, 50), 8000);
  assert.equal(reducedPrice(5000, 6000, 50), 5000);
  assert.equal(reducedPrice(5000, null, 50), 5000);
  for (const formula of ["", "0/0", "1/0", "-1", "unknown", "("])
    assert.equal(
      quote({ ...product, pricing: { formula } }, make(1)).ready,
      false,
    );
});
test("margins are weighted by sales and missing actuals stay unknown", () => {
  const a = { revenue: 5000, cost: 2000 };
  assert.equal(margin([a]).percent, 60);
  assert.equal(margin([a, { revenue: 15000, cost: 0 }]).percent, 90);
  assert.equal(margin([a, { revenue: 15000, cost: null }]).percent, null);
  assert.equal(margin([{ revenue: 0, cost: 0 }]).percent, null);
});
test("reward threshold is strict and fees remain separate", () => {
  const settings = { threshold: 1000, values: [5, 10] };
  assert.equal(rewardFor(settings, 1000), 0);
  assert.equal(
    rewardFor(settings, 1001, () => 0.9),
    10,
  );
  assert.deepEqual(totals([{ price: 101 }, { price: 200 }], 399, 50, 5), {
    discount: 15,
    discounts: [5, 10],
    subtotal: 301,
    total: 735,
  });
});
test("courier needs a street address, collection needs a specific location", () => {
  const buyer = {
    name: "Anna",
    email: "TEST@example.test",
    phone: "+421900000000",
    delivery: "zbox",
    payment: "transfer",
  };
  assert.equal(checkoutSchema.safeParse(buyer).success, false);
  assert.equal(
    checkoutSchema.parse({ ...buyer, destination: "Test Z-BOX" }).email,
    "test@example.test",
  );
  assert.equal(
    checkoutSchema.safeParse({
      ...buyer,
      destination: "Box",
      delivery: "courier",
    }).success,
    false,
  );
});
test("PAY by square round trips the exact amount, reference and beneficiary", () => {
  const bank = { name: "Test Merchant", iban: "SK9611000000002918599669" };
  const payment = decode(payCode(bank, 12345, "1234567890")).payments[0];
  assert.equal(payment.amount, 123.45);
  assert.equal(payment.currencyCode, "EUR");
  assert.equal(payment.variableSymbol, "1234567890");
  assert.equal(payment.beneficiary?.name, bank.name);
  assert.equal(payment.bankAccounts[0].iban, bank.iban);
});

test("review quantities distinguish photos, prints and sets in both languages", () => {
  assert.equal(quantityLabel("en", 1, 5, false), "1 photo · 5 prints");
  assert.equal(quantityLabel("en", 2, 3, true), "2 photos · 3 products");
  assert.equal(quantityLabel("sk", 2, 5, false), "2 fotografie · 5 výtlačkov");
});

test("partner offers follow the effective print price and leave fees and feedback rewards separate", () => {
  const print = quote(product, make(2, 1), 0, 20);
  assert.deepEqual(print.galleryOffer, { percent: 20, saved: 30 });
  assert.equal(print.price, 120);
  assert.deepEqual(publicQuote(print).galleryOffer, print.galleryOffer);
  assert.equal(quote(product, print.item, 0, 20).price, 120);
  assert.equal(quote(product, print.item).price, 150);
  for (const invalid of [-1, 0, 91, 100, 2.4, NaN]) {
    assert.equal(quote(product, print.item, 0, invalid).galleryOffer, null);
  }
  assert.deepEqual(totals([print, { price: 200 }], 250, 50, 10), {
    discounts: [0, 20],
    discount: 20,
    subtotal: 320,
    total: 600,
  });
});
