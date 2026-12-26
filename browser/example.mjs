import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

test("the optional frame uses one local file and never gates a print", async (t) => {
  const { origin, close, mf } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  for (const [locale, width] of [
    ["en", 1280],
    ["sk", 390],
  ]) {
    const page = await browser.newPage({
      baseURL: origin,
      viewport: { width, height: 844 },
    });
    page.setDefaultTimeout(16000);
    let watch = false;
    const external = [];
    await page.route("**/*", (route) => {
      const req = route.request();
      if (watch && (req.resourceType() === "image" || req.method() !== "GET"))
        external.push(req.url());
      return new URL(req.url()).origin === origin
        ? route.continue()
        : route.abort();
    });
    const main = page.locator("main");
    const sk = locale === "sk";
    await page.goto(sk ? "/sk/objednavka" : "/en/order");
    await main
      .locator('input[type="file"]')
      .setInputFiles({
        name: "family.jpg",
        mimeType: "image/jpeg",
        buffer: readFileSync("public/family.jpg"),
      });
    const button = main.getByRole("button", {
      name: sk ? "Ukážka v ráme" : "See it framed",
    });
    await button.waitFor();
    await page.waitForLoadState("networkidle");
    watch = true;
    await button.click();
    const modal = page.getByRole("dialog");
    const canvas = modal.locator("canvas");
    await canvas.waitFor();
    assert.ok(
      await canvas.evaluate(
        (c) =>
          c.width === 900 &&
          c.getContext("2d").getImageData(350, 150, 1, 1).data[3] === 255,
      ),
    );
    await modal.getByText(sk ? /Ilustračná/ : /Illustration only/).waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    if (process.env.EXAMPLE_SHOTS)
      await page.screenshot({
        path: process.env.EXAMPLE_SHOTS + "/" + locale + ".jpg",
        quality: 90,
        animations: "disabled",
      });
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      window.createImageBitmap = async () => {
        throw Error("unsupported");
      };
    });
    await modal.waitFor({ state: "detached" });
    await button.click();
    await modal.getByText(sk ? /nepodarilo/ : /unavailable/).waitFor();
    await page.keyboard.press("Escape");
    assert.deepEqual(external, []);
    watch = false;
    await main
      .getByRole("button", { name: sk ? "Skontrolovať" : "Review order" })
      .click();
    await page.waitForURL(/bag=1/);
    const bucket = await mf.getR2Bucket("PHOTOS");
    assert.equal(
      (await bucket.list({ prefix: "original/" })).objects.length,
      sk ? 2 : 1,
    );
    await page.close();
  }
});
