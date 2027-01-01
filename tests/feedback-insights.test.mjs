import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  deliveredSince,
  feedbackEntries,
  moodOf,
  rewardResult,
  saveLabels,
  suggestLabels,
  summarize,
  validLabels,
} from "../src/shop/feedback-insights.ts";
import { consentFor, saveResponse, bestReward } from "../src/shop/rewards.ts";
import { savePreference } from "../src/shop/settings/preferences.ts";

const short = (text) =>
  suggestLabels(text)
    .map(({ topic, mood }) => topic + (mood === "praise" ? "+" : "-"))
    .join(" ");

test("topics are guessed from Slovak and English words", () => {
  for (const [text, expected] of [
    ["Farby sú krásne, balenie bolo pevné.", "print+ packaging+"],
    ["Panel je krásny, ale prišiel o dva dni neskôr.", "print+ delivery-"],
    ["Rýchle dodanie, ďakujem!", "delivery+"],
    ["Fotky nie sú dobré.", "print-"],
    ["Panel prišiel o dva dni neskôr.", "delivery-"],
    ["The photos arrived late.", "delivery-"],
    [
      "The colours are beautiful but the parcel arrived late.",
      "print+ delivery-",
    ],
    ["The box was damaged.", "packaging-"],
    ["Super!", "other+"],
    ["Objednal som dvakrát.", ""],
  ])
    assert.equal(short(text), expected, text);
  assert.equal(moodOf([]), undefined);
});

async function fixture(t) {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified) VALUES('buyer','buyer@example.invalid',1),('admin','admin@example.invalid',1)",
    )
    .run();
  const order = async (id, product = "panel") => {
    await db
      .prepare(
        `INSERT INTO "order"(id,reference,email,status,userId,total,snapshot,created)
        VALUES(?,?,'buyer@example.invalid','delivered','buyer',2000,?,'2026-05-02T00:00:00Z')`,
      )
      .bind(
        id,
        "ref-" + id,
        JSON.stringify({
          locale: "sk",
          lines: [
            {
              item: { id: "a", productId: product },
              name: { sk: product, en: product },
            },
          ],
          reward: { cents: 100, eligible: 1900 },
        }),
      )
      .run();
    await db
      .prepare(
        "INSERT INTO outbox(id,orderId,staff,status,revision,created) VALUES(?,?,0,'delivered',1,'2026-05-03T00:00:00Z')",
      )
      .bind("mail-" + id, id)
      .run();
  };
  const respond = (id, text, percent) =>
    saveResponse(
      db,
      id,
      "buyer",
      text,
      percent === undefined
        ? undefined
        : { locale: "sk", version: consentFor(percent) },
    );
  return { db, order, respond };
}

test("the overview finds repeated criticism and what waits for a reply", async (t) => {
  const { db, order, respond } = await fixture(t);
  for (const id of ["one", "two", "three"]) await order(id);
  await order("four", "prints");
  await respond("one", "Panel prišiel neskoro.", 5);
  await respond("two", "Dodanie meškalo.");
  await respond("three", "Krásne farby.", 5);
  let sum = summarize(await feedbackEntries(db));
  assert.deepEqual(
    [sum.total, sum.happy, sum.criticised, sum.unanswered.length],
    [3, 1, 2, 2],
  );
  assert.equal(sum.repeated.topic, "delivery");
  assert.equal(sum.repeated.count, 2);
  assert.equal(sum.products[0].total, 3);
  assert.equal(await deliveredSince(db, "2026-05-01"), 4);

  await db
    .prepare(
      "INSERT INTO outbox(id,orderId,staff,status,revision,note,created) VALUES('note-1','two',0,'delivered',1,'Mrzí nás to.','2099-01-01T00:00:00Z')",
    )
    .run();
  assert.ok(
    await saveLabels(db, "one", [{ topic: "print", mood: "praise" }], "admin"),
  );
  assert.equal(await saveLabels(db, "none", [], "admin"), false);
  const entries = await feedbackEntries(db);
  assert.equal(entries.find(({ orderId }) => orderId === "one").checked, true);
  sum = summarize(entries);
  assert.equal(sum.unanswered.length, 0);
  assert.equal(sum.repeated, undefined);
  for (const wrong of [
    null,
    [{ topic: "x", mood: "praise" }],
    [{ topic: "print", mood: "x" }],
    [
      { topic: "print", mood: "praise" },
      { topic: "print", mood: "criticism" },
    ],
  ])
    assert.equal(validLabels(wrong), false);
});

test("a changed reward applies to new responses only", async (t) => {
  const { db, order, respond } = await fixture(t);
  for (const id of ["old", "new", "stale", "free"]) await order(id);
  assert.ok(await respond("old", "Pekné.", 5));
  await savePreference(db, "reward", { percent: 8 }, 0, "admin");
  assert.equal(await respond("stale", "Pekné.", 5), false, "the old offer");
  assert.ok(await respond("new", "Pekné.", 8));
  const rate = async () =>
    (await db.prepare(bestReward).bind("buyer").first())?.percent;
  assert.equal(await rate(), 8);
  const { id } = await db
    .prepare("SELECT max(id) id FROM settingVersion")
    .first();
  await savePreference(db, "reward", { percent: 0 }, id, "admin");
  assert.ok(await respond("free", "Pekné.", 0));
  const entries = await feedbackEntries(db);
  assert.deepEqual(
    entries
      .map(({ orderId, percent, state }) => [orderId, percent, state])
      .sort(),
    [
      ["free", 0, "pending"],
      ["new", 8, "pending"],
      ["old", 5, "pending"],
    ],
  );
  await db
    .prepare("DELETE FROM feedbackPublication WHERE orderId IN ('old','new')")
    .run();
  assert.equal(await rate(), undefined, "no discount for nothing");
  await db
    .prepare("UPDATE feedback SET redeemedBy='stale' WHERE orderId='old'")
    .run();
  assert.deepEqual(await rewardResult(db, "2026-01-01"), {
    orders: 1,
    cents: 2000,
    cost: 100,
    eligible: 1900,
  });
});
