import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { importBooked } from "../src/shop/transfers.ts";

test("only staff can inspect and resolve an unmatched movement without collecting a payment", async (t) => {
  const { db, origin, close, mail } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  await importBooked(db, {
    source: "sample",
    cursor: "one",
    after: "",
    movements: [
      {
        id: "1740",
        reference: null,
        cents: 1500,
        currency: "EUR",
        booked: "2026-01-03T11:00:00Z",
      },
    ],
  });
  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width: 1280, height: 840 },
  });
  page.setDefaultTimeout(15000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/en/orders/transfers?id=sample:1740");
  assert.doesNotMatch(await page.locator("main").innerText(), /1740/);
  const token = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified,role) VALUES('staff','staff@example.invalid',?,'admin')",
    )
    .bind(Date.now())
    .run();
  await db
    .prepare(
      "INSERT INTO session(sessionToken,userId,expires) VALUES(?,'staff',?)",
    )
    .bind(token, Date.now() + 300000)
    .run();
  await page
    .context()
    .addCookies([{ name: "authjs.session-token", value: token, url: origin }]);
  await page.goto("/en/orders/attention");
  const link = page.locator('main a[href*="transfers"]');
  await link.waitFor();
  if (process.env.BANK_SHOTS)
    await page.screenshot({
      path: process.env.BANK_SHOTS + "/queue.png",
      animations: "disabled",
      fullPage: true,
    });
  await link.click();
  const decision = page.locator("textarea");
  await decision.waitFor();
  if (process.env.BANK_SHOTS)
    await page.screenshot({
      path: process.env.BANK_SHOTS + "/review-1280.png",
      animations: "disabled",
      fullPage: true,
    });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sk/objednavky/prevody?id=sample:1740");
  await decision.fill("Odovzdané na kontrolu účtovníčke.");
  if (process.env.BANK_SHOTS)
    await page.screenshot({
      path: process.env.BANK_SHOTS + "/review.png",
      animations: "disabled",
      fullPage: true,
    });
  await page.locator("main button[type=submit]").click();
  await page.locator("main [role=status]").waitFor();
  await page.goto("/en/orders/attention");
  assert.equal(await link.count(), 0);
  assert.equal(
    await db.prepare("SELECT reviewer FROM bankMovement").first("reviewer"),
    "staff",
  );
  assert.equal(
    await db
      .prepare("SELECT invoiceEvent FROM bankMovement")
      .first("invoiceEvent"),
    null,
  );
  assert.equal(mail.length, 0);
});
