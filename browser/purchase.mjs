import { assignRole } from "./role-fixture.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

export async function purchase(
  t,
  screenshots,
  { pricingTests = false, points, hasTouch = false, locale } = {},
) {
  const { db, origin, mf, mail, close } = await startShop({
    checkout: true,
    pricingTests,
    points,
  });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    ...(locale && {
      args: ["--lang=" + locale],
      env: {
        ...process.env,
        LANG: locale.replace("-", "_") + ".UTF-8",
        LC_ALL: locale.replace("-", "_") + ".UTF-8",
        LANGUAGE: locale.replace("-", "_"),
      },
    }),
  });
  t.after(() => browser.close());
  const errors = [];
  async function client(role) {
    const token = crypto.randomUUID();
    await db
      .prepare("INSERT INTO user(id,email,emailVerified,phone) VALUES(?,?,?,?)")
      .bind(role, role + "@example.invalid", Date.now(), "+421 900 000 000")
      .run();
    await assignRole(db, role, role);
    await db
      .prepare("INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)")
      .bind(token, role, Date.now() + 300000)
      .run();
    const context = await browser.newContext({
      baseURL: origin,
      hasTouch,
      locale,
      viewport: { width: 1280, height: 940 },
    });
    await context.addCookies([
      { url: origin, name: "authjs.session-token", value: token },
    ]);
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    context.setDefaultTimeout(25000);
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    return page;
  }
  async function shot(page, name, width = 1280) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(async () => {
      window.scrollTo(0, 0);
      await document.fonts.ready;
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      name,
    );
    if (screenshots)
      await page.screenshot({
        path: screenshots + "/" + name + "-" + width + ".png",
        fullPage: true,
        animations: "disabled",
      });
  }
  const admin = await client("admin");
  const customer = await client("customer");
  return { db, origin, mf, mail, admin, customer, errors, shot };
}
