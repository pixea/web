import { test } from "node:test";
import assert from "node:assert/strict";
import { record, timing } from "../src/shop/instructions/metrics.ts";
import { orderTiming } from "../src/shop/instructions/timing.ts";

test("timing input cannot label staff alerts or carry customer data", () => {
  const valid = { stage: "offer", locale: "sk", count: 80, ms: 3100 };
  assert.deepEqual(timing.parse(valid), valid);
  for (const extra of [
    { stage: "openai" },
    { stage: "processing" },
    { outcome: "billing" },
    { text: "private" },
    { id: "guest" },
    { locale: "private" },
    { model: "external" },
    { count: 0 },
    { ms: -1 },
    { ms: 3600001 },
  ])
    assert.equal(timing.safeParse({ ...valid, ...extra }).success, false);
});

test("data points retain only cohort, language, model, effort, batch range, result and time", () => {
  const rows = [];
  const dataset = { writeDataPoint: (row) => rows.push(row) };
  for (const [host, source] of [
    ["dev.pixea.sk", "dev"],
    ["pixea.sk", "shop"],
    ["private.pixea.sk", "branch"],
    ["private.workers.dev", "checks"],
  ]) {
    record(dataset, "https://" + host + "/private?contact=private", {
      locale: "sk",
      count: 80,
      stage: "openai",
      outcome: "direct",
      ms: 1603,
      text: "private",
      cart: "private",
      account: "private",
    });
    assert.deepEqual(rows.at(-1), {
      indexes: [source + ":openai"],
      blobs: [source, "sk", "gpt-6-luna", "low", "50-99", "openai", "direct"],
      doubles: [1603],
    });
  }
  assert.doesNotMatch(JSON.stringify(rows), /private/);
});

test("upload overlap, first result, clarification and completion are counted independently", (t) => {
  const rows = [];
  let now = 100;
  t.mock.method(globalThis, "fetch", async (path, options) => {
    assert.equal(path, "/api/order-timing");
    rows.push(timing.parse(JSON.parse(options.body)));
  });
  t.mock.method(performance, "now", () => now);
  const flow = orderTiming("sk");
  flow.select(80);
  now = 280;
  flow.ready(80, true, true);
  flow.ready(80, true, true);
  now = 900;
  flow.submit();
  now = 1800;
  flow.endpoint();
  now = 1900;
  flow.visible("clarification");
  now = 2800;
  flow.submit();
  now = 4100;
  flow.endpoint();
  now = 7500;
  flow.ready(80, false, true);
  now = 7690;
  flow.quote(7500);
  now = 7720;
  flow.visible("offer");
  flow.visible("offer");
  flow.apply();
  flow.finish(false);
  assert.deepEqual(
    rows.map(({ stage, ms }) => [stage, ms]),
    [
      ["examples", 180],
      ["endpoint", 900],
      ["clarification", 1000],
      ["endpoint", 1300],
      ["upload", 7400],
      ["quote", 190],
      ["offer", 4920],
      ["after_upload", 220],
      ["applied", undefined],
      ["assisted_complete", undefined],
    ],
  );
});

test("declining assistance is distinct from an interruption or a saved comment", (t) => {
  const stages = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    stages.push(JSON.parse(options.body).stage);
    throw Error("offline");
  });
  const flow = orderTiming("en");
  flow.ready(1, false, false);
  flow.manual();
  flow.submit();
  flow.manual();
  flow.visible("offer");
  flow.submit();
  flow.visible("fallback");
  flow.finish(true);
  assert.deepEqual(stages, [
    "skipped",
    "abandoned",
    "fallback",
    "fallback_complete",
  ]);
});

test("the report separates the human preview from automation and production", async () => {
  const { reportQuery } = await import("../scripts/order-report.mjs");
  const dev = reportQuery();
  assert.match(dev, /FROM pixea_orders_preview/);
  assert.match(dev, /blob1 = 'dev'/);
  assert.match(dev, /ORDER BY locale, model, effort, batch, stage, outcome/);
  assert.match(dev, /quantileExactWeighted\(0.95\)/);
  assert.match(reportQuery("shop"), /FROM pixea_orders_production/);
  assert.match(reportQuery("checks"), /blob1 = 'checks'/);
  assert.throws(() => reportQuery("dev' OR 1 = 1"));
  assert.throws(() => reportQuery("dev", 0));
});
