import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { scenario } from "./scenario.mjs";
import { startShop } from "./local.mjs";

test("guest upload survives reload and stays private", async (t) => {
  const shop = await startShop();
  t.after(shop.close);
  const { origin, db, mail } = shop;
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
    { page, context, browser },
    { origin, suite: "upload" },
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(result.warnings, []);
  const cart = JSON.parse(
    await db.prepare('SELECT content FROM "guest-cart"').first("content"),
  );
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0].productId, "sample");
  assert.equal(cart.items[0].files.items.length, 1);
  const [photo] = cart.items[0].files.items;
  const stranger = await browser.newContext();
  for (const path of [
    "/thumbnail/" + photo.s3Key,
    "/download?key=" + encodeURIComponent(photo.s3Key),
  ]) {
    const url = origin + "/api/s3" + path;
    assert.equal((await context.request.get(url)).status(), 200);
    assert.equal((await stranger.request.get(url)).status(), 404);
  }
  assert.deepEqual(mail, []);
});
