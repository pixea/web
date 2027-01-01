import assert from "node:assert/strict";
import { test } from "node:test";
import { startShop } from "../browser/local.mjs";
import { defaults } from "../src/lib/shop-details.ts";
import { preflight, counts } from "../scripts/shop-preflight.mjs";

test("release checks use local counts and report missing settings by name only", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const check = () => db.prepare(counts).first();
  const data = await check();
  assert.equal(data.staff, 0);
  assert.equal(data.products, 1);
  assert.equal(data.incomplete, 0);
  const unapproved = () => ({ email: "shop@example.invalid" });
  const problems = preflight(data, unapproved);
  assert.ok(problems.includes("verified administrator"));
  assert.ok(problems.includes("shop.phone"));
  assert.ok(problems.includes("sk.terms"));
  assert.ok(problems.includes("en.privacy"));
  assert.doesNotMatch(problems.join(" "), /example.invalid/);
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified,roles) VALUES('a','shop@example.invalid',1,json_array('customer','admin'))",
    )
    .run();
  const page = { approved: true, markdown: "Test" };
  const approved = (key) =>
    key === "shop"
      ? { ...defaults, email: "shop@example.invalid" }
      : { terms: page, privacy: page, delivery: page, about: page };
  Object.assign(process.env, {
    PACKETA_API_KEY: "test-key",
    PACKETA_API_PASSWORD: "test-password",
    AUTH_SECRET: "local-only",
    AUTH_RESEND_KEY: "never-send",
    PIXEA_MAIL_ORIGIN: "https://shop.example.invalid",
    PIXEA_STAFF_EMAIL: "shop@example.invalid",
    PIXEA_IBAN: "SK5000000000000000000001",
    PIXEA_BENEFICIARY: "Test Print",
    PIXEA_SHIPPING: JSON.stringify({ courier: { fee: 100, collection: 0 } }),
  });
  assert.deepEqual(preflight(await check(), approved), []);
  await db.prepare("UPDATE product SET pricing='{}'").run();
  process.env.PIXEA_SHIPPING = JSON.stringify({ zbox: { fee: 10 } });
  process.env.PIXEA_MAIL_ORIGIN = "http://bad.example.invalid";
  assert.deepEqual(preflight(await check(), approved), [
    "active bilingual catalog",
    "PIXEA_MAIL_ORIGIN",
    "delivery and payment methods",
  ]);
});
