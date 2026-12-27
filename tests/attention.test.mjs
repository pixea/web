import { test } from "node:test";
import assert from "node:assert/strict";
import {
  businessMinutes,
  businessCutoff,
  groupAttention,
  stageLimits,
} from "../src/shop/attention.ts";

test("the original reason disappears without hiding another issue on the order", () => {
  const now = Date.parse("2026-03-19T13:00:00Z");
  function event(reason, hours, orderId, reference, href) {
    return {
      reason,
      since: new Date(businessCutoff(now, hours)).toISOString(),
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

test("review and production use elapsed hours unless the shop overrides the limits", () => {
  assert.deepEqual(stageLimits(), { new: 6, processed: 24 });
  assert.deepEqual(stageLimits('{"prepared":12}'), { prepared: 12 });
  for (const config of [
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

test("Bratislava opening hours pause overnight, on weekends, and over both DST changes", () => {
  for (const [from, to, hours] of [
    ["2026-03-27T14:00:00+01:00", "2026-03-30T12:00:00+02:00", 6],
    ["2026-10-23T12:30:00+02:00", "2026-10-28T12:30:00+01:00", 24],
    ["2026-04-02T15:00:00+02:00", "2026-04-07T13:00:00+02:00", 6],
    ["2026-12-23T15:30:00+01:00", "2026-12-28T13:30:00+01:00", 6],
    ["2027-01-05T13:00:00+01:00", "2027-01-07T11:00:00+01:00", 6],
    ["2027-03-25T13:00:00+01:00", "2027-03-30T11:00:00+02:00", 6],
    ["2026-09-15T08:00:00+02:00", "2026-09-15T16:00:00+02:00", 8],
    ["2027-09-14T15:00:00+02:00", "2027-09-16T13:00:00+02:00", 6],
  ]) {
    const start = Date.parse(from),
      end = Date.parse(to);
    assert.equal(businessMinutes(start, end), hours * 60, from);
    assert.equal(businessCutoff(end, hours), start, from);
    assert.equal(businessMinutes(start, end - 1), hours * 60 - 1, from);
  }
  assert.equal(
    businessMinutes(
      Date.parse("2026-04-03T08:30:00Z"),
      Date.parse("2026-04-07T06:00:00Z"),
    ),
    0,
  );
  assert.equal(
    businessMinutes(
      Date.parse("2026-04-04T08:30:00Z"),
      Date.parse("2026-04-07T06:35:00Z"),
    ),
    35,
  );
});
