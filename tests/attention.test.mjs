import { test } from "node:test";
import assert from "node:assert/strict";
import { groupAttention, stageLimits } from "../src/shop/attention.ts";

test("the original reason disappears without hiding another issue on the order", () => {
  const now = Date.now();
  function event(reason, hours, orderId, reference, href) {
    return {
      reason,
      since: new Date(now - hours * 3600000).toISOString(),
      orderId,
      reference,
      href,
    };
  }
  const sources = {
    orders: [event("stage", 72, "A", "1001", "/en/orders/A")],
    mail: undefined,
    bank: [event("bank", 10, undefined, "M45", "/en/payments/M45")],
    invoices: [event("invoice", 24, "A", "1001", "/en/invoices/101")],
    corrections: [
      event("review", 2, "B", "1002", "/en/orders/B"),
      event("customer", 1, "C", "1003", "/en/orders/C"),
    ],
  };
  const groups = groupAttention(sources, "", 0, now);
  assert.deepEqual(
    groups.map((items) => items.map((item) => item.reason)),
    [["stage", "invoice"], ["bank"], ["review"], ["customer"]],
  );
  assert.equal(groups[0][1].href, "/en/invoices/101");
  assert.deepEqual(groupAttention(sources, "review", 2, now), [
    [sources.corrections[0]],
  ]);
  assert.deepEqual(groupAttention(sources, "", 24, now), [groups[0]]);
  sources.invoices = [];
  const open = groupAttention(sources, "", 0, now);
  assert.deepEqual(open[0], sources.orders);
  assert.equal(open[1][0].href, "/en/payments/M45");
  assert.equal(open[1][0].orderId, undefined);
  assert.equal(open[2][0].reason, "review");
});

test("inactivity checks require explicit positive limits for active stages", () => {
  for (const config of [
    undefined,
    "",
    "{",
    "null",
    "{}",
    '{"delivery":-1}',
    '{"new":0}',
    '{"delivered":4}',
    '{"prepared":"1"}',
  ])
    assert.equal(stageLimits(config), undefined);
  assert.deepEqual(stageLimits('{"new":1,"processed":48}'), {
    new: 1,
    processed: 48,
  });
});
