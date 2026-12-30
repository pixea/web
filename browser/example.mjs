import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { leaveFiles } from "./files.mjs";
import { startShop } from "./local.mjs";

test("the frame reuses the visible photo across reloads and never gates a print", async (t) => {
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
      .setInputFiles(["public/design/butterfly.jpg", "public/family.jpg"]);
    await leaveFiles(page);
    const select = (name) => main.locator(`button[title="${name}"]`);
    await select("butterfly.jpg").waitFor();
    await select("family.jpg").click();
    const button = main.getByRole("button", {
      name: sk ? "Ukážka v ráme" : "See it framed",
    });
    await button.waitFor();
    await page.waitForLoadState("networkidle");
    const capture = async (suffix = "") => {
      if (!process.env.EXAMPLE_SHOTS) return;
      await page.screenshot({
        path: process.env.EXAMPLE_SHOTS + "/" + locale + suffix + ".jpg",
        quality: 90,
        animations: "disabled",
      });
    };
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture("-selected");
    watch = true;
    await button.click();
    const modal = page.getByRole("dialog");
    const canvas = modal.locator("canvas");
    await canvas.waitFor();
    assert.equal(await canvas.getAttribute("aria-label"), "family.jpg");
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
    await capture();
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "detached" });
    assert.deepEqual(external, []);
    watch = false;
    await select("butterfly.jpg").click();
    await page.waitForLoadState("networkidle");
    watch = true;
    await button.click();
    await canvas.waitFor();
    assert.equal(await canvas.getAttribute("aria-label"), "butterfly.jpg");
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
    await page.reload();
    await select("family.jpg").click();
    await button.waitFor();
    await page.waitForLoadState("networkidle");
    watch = true;
    await button.click();
    await canvas.waitFor();
    assert.equal(await canvas.getAttribute("aria-label"), "family.jpg");
    assert.deepEqual(external, []);
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "detached" });
    watch = false;
    await main
      .getByRole("button", { name: sk ? "Pokračovať" : "Continue" })
      .click();
    await page.waitForURL(/bag=1/);
    const bucket = await mf.getR2Bucket("PHOTOS");
    assert.equal(
      (await bucket.list({ prefix: "original/" })).objects.length,
      sk ? 4 : 2,
    );
    await page.close();
  }
});
