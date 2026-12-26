import test from "node:test";
import assert from "node:assert/strict";
import { comparePrices } from "../src/app/[locale]/rewards/compare.ts";

test("compare a reduction of markup with a reduction of the margin rate before a gallery discount", () => {
  assert.deepEqual(comparePrices(10000, 6000, 50, 10), {
    amount: { customer: 8000, gallery: 7200 },
    rate: { customer: 7500, gallery: 6750 },
  });
  assert.equal(comparePrices(10000, null, 50, 10), null);
  assert.equal(comparePrices(10000, 0, 50, 0).amount.customer, 5000);
  assert.equal(comparePrices(10000, 0, 50, 0).rate, null);
  for (const cost of [10000, 12000]) {
    const result = comparePrices(10000, cost, 50, 0);
    assert.deepEqual(result.amount, { customer: 10000, gallery: 10000 });
    assert.deepEqual(result.amount, result.rate);
  }
  assert.equal(comparePrices(1001, 600, 50, 10).amount.customer, 800);
  for (const percent of [101, -1, Infinity, 1.5]) {
    assert.equal(comparePrices(10000, 6000, percent, 10), null);
    assert.equal(comparePrices(10000, 6000, 50, percent), null);
  }
});
