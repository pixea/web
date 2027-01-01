import { assignRole } from "./role-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { snapshot, now } from "../tests/accounting/structured.mjs";
import { insert, network, settings } from "../tests/accounting/verteco.mjs";

const shots = process.env.VERTECO_SHOTS;
async function capture(page, name, anchor) {
  await page.evaluate(() => document.fonts.ready);
  await anchor.evaluate((el) =>
    window.scrollBy(0, el.getBoundingClientRect().top - 98),
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await page.screenshot({
      path: shots + "/" + name + ".png",
      animations: "disabled",
    });
  }
}
for (const locale of ["sk", "en"])
  test(
    locale + " staff checks business delivery and tax report separately",
    async (t) => {
      const sk = locale === "sk";
      const mock = network();
      const { db, origin, close } = await startShop({
        invoices: true,
        checkout: true,
        verteco: { settings, now, fetch: mock.fetch },
      });
      t.after(close);
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
      });
      t.after(() => browser.close());
      const context = await browser.newContext({
        baseURL: origin,
        viewport: sk
          ? { width: 390, height: 844 }
          : { width: 1280, height: 940 },
        colorScheme: sk ? "dark" : "light",
        locale: sk ? "sk-SK" : "en-GB",
      });
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin
          ? route.continue()
          : route.abort(),
      );
      const token = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO user(id,email,emailVerified) VALUES('staff','staff@example.invalid',?)",
        )
        .bind(now)
        .run();
      await assignRole(db, "staff", "admin");
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,'staff',?)",
        )
        .bind(token, Math.max(Date.now(), now) + 86400000)
        .run();
      await context.addCookies([
        { name: "authjs.session-token", value: token, url: origin },
      ]);
      const order = structuredClone(snapshot);
      order.locale = locale;
      order.checkout.phone = "+421 900 000 000";
      order.checkout.billing.name = "Ukážková spoločnosť, s. r. o.";
      order.destination = "Testovacia 2, Prešov";
      order.lines[0].item.files.items[0] = {
        pieces: 100,
        id: "photo",
        s3Key: "photo-key",
        name: "family.jpg",
        size: 500,
        hasThumbnail: false,
      };
      await insert(db, "501", order);
      await db.prepare("UPDATE 'order' SET photoExpires=1").run();
      const staff = await context.newPage();
      staff.setDefaultTimeout(18000);
      await staff.goto((sk ? "/sk/objednavky/" : "/en/orders/") + "501");
      const review = staff.locator("#documents");
      await review
        .getByText(sk ? "Vystaviť doklad k platbe" : "Issue advance invoice")
        .click();
      const send = review.getByRole("button", {
        name: sk
          ? /Vystaviť a poslať cez Verteco/
          : /Issue and send via Verteco/,
      });
      mock.mode = "missing";
      await send.click();
      await review
        .getByRole("alert")
        .filter({ hasText: /Peppol/ })
        .waitFor();
      assert.equal(mock.sends.length, 0);
      assert.equal(
        await db.prepare("SELECT count(*) n FROM invoice").first("n"),
        0,
      );
      mock.mode = "normal";
      await send.click();
      await review.getByText(sk ? /Čaká na doručenie/ : /In transit/).waitFor();
      assert.equal(mock.sends.length, 1);
      await capture(staff, locale + "-pending", review);
      const delivery = [...mock.accepted.values()][0];
      const receipt = delivery.fsReport;
      delivery.fsReport = { state: "reported" };
      const check = review.getByRole("button", {
        name: sk ? "Overiť doručenie" : "Check delivery",
      });
      await check.click();
      await review
        .getByText(sk ? /Peppol · Doručené/ : /Peppol · Delivered/)
        .waitFor();
      await review
        .getByText(sk ? /Čaká na potvrdenie C5/ : /Awaiting C5 response/)
        .waitFor();
      delivery.fsReport = { state: "reported", c5ResponseCode: "AB" };
      await check.click();
      await review
        .getByText(sk ? /Skontrolujte hlásenie/ : /Review report/)
        .waitFor();
      await capture(staff, locale + "-report", review);
      delivery.fsReport = receipt;
      await check.click();
      await check.waitFor({ state: "detached" });
      await review
        .getByText(sk ? /Potvrdiť dodanie/ : /Confirm supply/)
        .click();
      await review.locator("input[type=date]").fill("2027-01-09");
      await review.locator("input[type=date]").blur();
      await capture(staff, locale + "-delivered", review);
      const report = review
        .locator("summary")
        .filter({ hasText: sk ? /Nahlásené/ : /Reported/ });
      await report.click();
      await review.getByText(/C5 · AP/).waitFor();
      await report.click();
      mock.mode = "refuse";
      await send.click();
      await review
        .getByText(sk ? /Peppol · Nedoručené/ : /Peppol · Delivery failed/)
        .waitFor();
      assert.equal(mock.sends.length, 2);
      await capture(staff, locale + "-review", review);
      assert.equal(
        await db
          .prepare("SELECT settledCents FROM 'order'")
          .first("settledCents"),
        1200,
      );
    },
  );
