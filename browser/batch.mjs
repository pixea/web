import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { scenario } from "./scenario.mjs";

test("measure both public product paths and the first six-photo upload without retry", async (t) => {
  const { origin, db, close, mail } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage();
  const result = await scenario(
    { browser, context, page },
    { origin, suite: "batch" },
  );
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(result.measurements.visits.length, 10);
  assert.equal(result.measurements.accessRetries, 0);
  assert.equal(result.measurements.uploads, 6);
  assert.equal(mail.length, 0);
  const files = JSON.parse(
    await db.prepare('SELECT content FROM "guest-cart"').first("content"),
  ).items[0].files.items;
  assert.equal(files.length, 6);
  assert.equal(new Set(files.map((x) => x.s3Key)).size, 6);
  t.diagnostic(JSON.stringify(result.measurements));
});
