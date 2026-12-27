import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { scenario } from "./scenario.mjs";

for (const guided of [false, true]) {
  test(
    "verify all six originals with " +
      (guided ? "the order prompt" : "manual settings"),
    async (t) => {
      let requests = 0;
      const { origin, db, close, mail } = await startShop({
        interpret: guided
          ? () => {
              requests++;
              return {};
            }
          : undefined,
      });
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
      let awaitingTiming = false;
      let interrupted = false;
      if (guided) {
        await page.route("**/api/order-timing", async (route) => {
          if (route.request().postDataJSON().stage === "skipped") {
            awaitingTiming = true;
            await new Promise((resolve) => setTimeout(resolve, 900));
          }
          await route.continue();
        });
        page.on("response", (response) => {
          if (
            response.url() === origin + "/api/order-timing" &&
            response.request().postDataJSON().stage === "skipped"
          )
            awaitingTiming = false;
        });
        page.on("request", (request) => {
          if (request.isNavigationRequest() && awaitingTiming)
            interrupted = true;
        });
      }
      const result = await scenario(
        { browser, context, page },
        { origin, suite: "batch" },
      );
      assert.ok(result.ok, JSON.stringify(result));
      assert.equal(interrupted, false);
      assert.equal(result.measurements.visits.length, 10);
      assert.equal(result.measurements.accessRetries, 0);
      assert.equal(result.measurements.uploads, 6);
      assert.equal(mail.length, 0);
      assert.equal(requests, 0);
      assert.equal(result.measurements.guided, guided);
      const files = JSON.parse(
        await db.prepare('SELECT content FROM "guest-cart"').first("content"),
      ).items[0].files.items;
      assert.equal(files.length, 6);
      assert.equal(new Set(files.map((x) => x.s3Key)).size, 6);
      t.diagnostic(JSON.stringify(result.measurements));
    },
  );
}
