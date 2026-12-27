import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { reminder } from "../retention/reminder.mjs";
import { unsubscribe } from "../retention/notifications.mjs";
import { startShop } from "./local.mjs";

async function capture(page, name) {
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  if (process.env.REMINDER_SHOTS)
    await page.locator("body").screenshot({
      path: process.env.REMINDER_SHOTS + "/" + name + ".png",
    });
}

test("cart email fits small screens, confirms opt-out and returns verified customers to their own cart", async (t) => {
  const { db, close, origin } = await startShop({ checkout: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const env = { AUTH_SECRET: crypto.randomUUID(), DB: db };
  for (const locale of ["sk", "en"]) {
    const id = crypto.randomUUID();
    const email = locale + "@example.invalid";
    const sk = locale === "sk";
    const base = "/" + locale + "/auth";
    const cart = sk ? "/sk/objednavka" : "/en/order";
    await db
      .prepare(
        "INSERT INTO user(id,email,emailVerified,reminderLocale) VALUES(?,?,1,'auto')",
      )
      .bind(id, email)
      .run();
    const preference = () =>
      db
        .prepare("SELECT reminderLocale FROM user WHERE id=?")
        .bind(id)
        .first("reminderLocale");
    const { html } = await reminder(origin, locale, env.AUTH_SECRET, id, email);
    const page = await browser.newPage({ baseURL: origin });
    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname !== "/api/unsubscribe-bag") return route.continue();
      const response = await unsubscribe(
        new Request(url, { method: req.method(), body: req.postData() }),
        env,
      );
      return route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    });
    await page.setContent(html);
    for (const [width, colorScheme] of [
      [320, "light"],
      [375, "dark"],
      [812, "light"],
      [812, "dark"],
    ]) {
      await page.setViewportSize({ width, height: 520 });
      await page.emulateMedia({ colorScheme });
      await capture(page, [locale, width, colorScheme].join("-"));
    }
    await page.setViewportSize({ width: 320, height: 650 });
    await page.emulateMedia({ colorScheme: sk ? "light" : "dark" });
    const resume = await page.locator("a.primary").getAttribute("href");
    const stop = page.getByRole("link", {
      name: sk ? "Vypnúť pripomienky" : "Stop reminders",
    });
    const optOut = await stop.getAttribute("href");
    await stop.click();
    await page.getByRole("button").waitFor();
    assert.equal(await preference(), "auto");
    await capture(page, locale + "-confirm");
    await page.getByRole("button").click();
    await page.getByRole("link").waitFor();
    assert.equal(await preference(), null);
    await capture(page, locale + "-success");
    const broken = new URL(optOut);
    broken.searchParams.set("code", "broken");
    assert.equal((await page.goto(broken.href)).status(), 400);
    assert.equal(
      await page.locator("a").getAttribute("href"),
      "mailto:info@pixea.sk",
    );
    await capture(page, locale + "-broken");

    await page.goto(resume);
    await page.locator("main input[type=email]").waitFor();
    assert.equal(await page.locator("input[name=lastPath]").inputValue(), cart);
    const token = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO session(sessionToken,userId,expires) VALUES (?,?,?)",
      )
      .bind(token, id, Date.now() + 300000)
      .run();
    await page
      .context()
      .addCookies([
        { name: "authjs.session-token", value: token, url: origin },
      ]);
    await page.goto(resume);
    await page.waitForURL(origin + cart);
    for (const target of [
      "/" + locale + "/contact",
      sk ? "/en/order" : "/sk/objednavka",
      "//example.invalid",
    ]) {
      await page.goto(base + "?" + new URLSearchParams({ redirect: target }));
      await page
        .locator("main")
        .getByText(email, { exact: true })
        .first()
        .waitFor();
      assert.equal(new URL(page.url()).pathname, base);
    }
    await page.goto(
      resume + "&order=" + crypto.randomUUID() + "&conversation=1",
    );
    await page.locator("main [role=alert]").first().waitFor();
    assert.equal(new URL(page.url()).pathname, base);
    await page.close();
  }
});
