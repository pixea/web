import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  crossover,
  fee,
  month,
  stripe,
  stripePremium,
  sumUp,
  tables,
  transfer,
} from "../scripts/card-payments.mjs";

test("idle months have no processing cost or per-order denominator", () => {
  for (const rate of [sumUp, stripe, stripePremium]) {
    assert.deepEqual(month(rate, 0, 0), { perOrder: null, total: 0 });
  }
});

test("fees round half up on each charge before monthly aggregation", () => {
  assert.deepEqual(month(sumUp, 1000, 5), { perOrder: 25, total: 125 });
  assert.deepEqual(month(stripe, 1000, 5), { perOrder: 40, total: 200 });
  for (const rate of [stripe, sumUp]) {
    assert.deepEqual(month(rate, 2500, 10), { perOrder: 63, total: 630 });
  }
  assert.equal(month(stripePremium, 2500, 10).total, 950);
  assert.equal(month(stripe, 5000, 10).total, 1000);
  assert.equal(month(sumUp, 5000, 10).total, 1250);
});

test("premium volume raises the unrounded crossover and can remove it", () => {
  assert.equal(crossover(0), 2500);
  assert.equal(Math.round(crossover(0.1)), 2874);
  assert.equal(Math.round(crossover(0.5)), 7143);
  assert.equal(crossover(10 / 13), null);
  assert.equal(crossover(1), null);
});

test("existing transfers receive the same offer without saving a card fee", () => {
  assert.deepEqual(transfer(sumUp, 2500, 10, 0), {
    onePercent: -250,
    delivery: -3000,
  });
  assert.equal(transfer(stripe, 2500, 10, 3).onePercent, -61);
  assert.equal(transfer(stripe, 2500, 10, 4).onePercent, 2);
  assert.deepEqual(transfer(sumUp, 2500, 10, 10), {
    onePercent: 380,
    delivery: -2370,
  });
});

test("€3 delivery breaks even when the rounded fee first reaches €3", () => {
  for (const [rate, cents] of [
    [sumUp, 11980],
    [stripe, 18300],
  ]) {
    assert.equal(transfer(rate, cents - 1, 1, 1).delivery, -1);
    assert.equal(transfer(rate, cents, 1, 1).delivery, 0);
  }
});

test("the model rejects impossible inputs", () => {
  assert.throws(() => month(sumUp, 1200, -1), RangeError);
  assert.throws(() => fee(stripe, 49), RangeError);
  assert.throws(() => fee(sumUp, 250.5), RangeError);
  assert.throws(() => crossover(1.1), RangeError);
  assert.throws(() => transfer(stripe, 2500, 3, 4), RangeError);
  assert.throws(() => transfer(sumUp, 299, 4, 4), RangeError);
});

test("published costs and transfer margins match the model", async () => {
  const report = await readFile(
    new URL("../docs/card-payments.md", import.meta.url),
    "utf8",
  );
  const normalize = (text) =>
    text.replace(/ +/g, " ").replace(/-{3,}:/g, "---:");
  for (const table of tables())
    assert.ok(normalize(report).includes(normalize(table)));
});
