import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  businessCutoff,
  businessMinutes,
  workingHours,
} from "../src/shop/attention.ts";
import {
  activeLimits,
  marginLevel,
  preferenceHistory,
  preferences,
  readPreferences,
  revisionOf,
  savePreference,
} from "../src/shop/settings/preferences.ts";

const calendar = {
  opens: 9 * 60 + 30,
  closes: 17 * 60,
  closed: [{ from: "2026-02-03", to: "2026-02-04" }],
};
const at = (text) => Date.parse(text + ":00+01:00");

test("opening hours and days off count everywhere", () => {
  // Monday 2 February 2026. Tuesday and Wednesday are off.
  assert.deepEqual(workingHours(at("2026-02-02T09:00"), calendar), {
    open: false,
    change: at("2026-02-02T09:30"),
  });
  assert.deepEqual(workingHours(at("2026-02-02T17:30"), calendar), {
    open: false,
    change: at("2026-02-05T09:30"),
  });
  assert.equal(
    businessMinutes(at("2026-02-02T16:00"), at("2026-02-05T10:30"), calendar),
    120,
  );
  assert.equal(
    businessCutoff(at("2026-02-05T10:30"), 2, calendar),
    at("2026-02-02T16:00"),
  );
});

test("each setting is checked, saved once and kept in the history", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db.prepare("INSERT INTO user(id,name) VALUES('a','Eva')").run();
  const defaults = await readPreferences(db);
  assert.deepEqual(defaults.margin, { good: 60, low: 40 });
  assert.deepEqual(activeLimits(defaults), { new: 6, processed: 24 });
  const save = (key, value, seen = 0) =>
    savePreference(db, key, value, seen, "a");
  for (const [key, value] of [
    ["margin", { good: 40, low: 40 }],
    ["margin", { good: NaN, low: 10 }],
    ["payments", { transfer: false, collection: false }],
    ["hours", { opens: 600, closes: 600, closed: [] }],
    [
      "hours",
      {
        opens: 480,
        closes: 960,
        closed: [{ from: "2026-02-04", to: "2026-02-03", note: "" }],
      },
    ],
    ["limits", { new: 0, processed: null, prepared: null, delivery: null }],
    ["__proto__", {}],
  ])
    assert.equal(await save(key, value), "invalid", key);
  assert.equal(await save("margin", { good: 50, low: 20 }), "saved");
  assert.equal(await save("margin", { good: 70, low: 30 }), "changed");
  const seen = revisionOf(await preferenceHistory(db), "margin");
  assert.equal(await save("margin", { good: 70, low: 30 }, seen), "saved");
  const history = await preferenceHistory(db);
  assert.deepEqual(
    history.map(({ value, previous, changedBy }) => [
      value.good,
      previous?.good,
      changedBy,
    ]),
    [
      [70, 50, "Eva"],
      [50, undefined, "Eva"],
    ],
  );
  const none = { new: null, processed: null, prepared: null, delivery: null };
  assert.equal(await save("limits", none), "saved");
  const now = await readPreferences(db);
  assert.equal(activeLimits(now), undefined);
  assert.deepEqual(now.margin, { good: 70, low: 30 });
  // A broken row falls back alone.
  await db
    .prepare(
      `INSERT INTO settingVersion(key,value,changedAt) VALUES('margin','{"good":1}',1)`,
    )
    .run();
  const broken = await readPreferences(db);
  assert.deepEqual(broken.margin, { good: 60, low: 40 });
  assert.equal(broken.limits.new, null);
});

test("margin levels include their limits", () => {
  const limits = { good: 60, low: 40 };
  for (const [ratio, level] of [
    [0.6, "good"],
    [0.599, "middle"],
    [0.4, "middle"],
    [0.399, "low"],
    [-0.1, "low"],
  ])
    assert.equal(marginLevel(ratio, limits), level);
  assert.ok(preferences.margin.safeParse({ good: 1, low: 0 }).success);
});
