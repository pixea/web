import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

test("print entry, code resend and a keyboard return with images unavailable", async (t) => {
  const { origin, close, mail } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  for (const [locale, width, height, route] of [
    ["en", 1280, 850, "/en/order"],
    ["sk", 390, 844, "/sk/objednavka"],
  ]) {
    const page = await browser.newPage({
      baseURL: origin,
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(15000);
    let fail = false;
    await page.route("**/*", async (r) => {
      const req = r.request();
      if (new URL(req.url()).origin !== origin) return r.abort();
      if (req.resourceType() === "image") {
        if (fail) return r.abort();
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return r.continue();
    });
    const main = page.locator("main");
    async function shot(key) {
      await page.evaluate(() => document.fonts.ready);
      if (key !== "short") {
        await main.locator('.photo[data-state="ready"]').nth(1).waitFor();
        await main
          .locator("img")
          .evaluateAll((images) =>
            Promise.all(
              images
                .filter((image) => image.loading !== "lazy")
                .map((image) => image.decode()),
            ),
          );
      }
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (process.env.DESIGN_SHOTS)
        await page.screenshot({
          path: process.env.DESIGN_SHOTS + "/" + locale + "-" + key + ".jpg",
          quality: 90,
          animations: "disabled",
        });
    }
    await page.goto("/" + locale);
    const upload = main.locator('a[href="' + route + '"]');
    assert.ok((await upload.boundingBox()).y < height - 50);
    await shot("home");
    await upload.focus();
    await page.keyboard.press("Enter");
    await main.locator('input[type="file"]').waitFor({ state: "attached" });
    const login =
      "/" + locale + "/auth?" + new URLSearchParams({ redirect: route });
    await page.goto(login);
    const email = main.locator('input[type="email"]');
    await email.fill(locale + "@example.invalid");
    await shot("login");
    await page.keyboard.press("Enter");
    const code = main.locator("input[name=token]");
    await code.waitFor();
    await page.waitForLoadState("networkidle");
    await shot("verify");
    if (width < 500) await page.setViewportSize({ width, height: 455 });
    await code.focus();
    await shot("short");
    assert.ok((await code.boundingBox()).y < page.viewportSize().height - 44);
    const sent = mail.length;
    await main
      .getByRole("button", { name: /Send a new code|Poslať nový kód/ })
      .click();
    await main.getByRole("status").waitFor();
    assert.equal(mail.length, sent + 1);
    await code.fill(mail.at(-1).text.match(/[A-Z0-9]{4}-[A-Z0-9]{4}/)[0]);
    await page.keyboard.press("Enter");
    await page.waitForURL(origin + route);
    fail = true;
    await page.goto("/" + locale);
    await upload.click();
    await main.locator("input[type=file]").waitFor({ state: "attached" });
    await page.close();
  }
});

test("pulling past the top reveals the gradient and settles back", async (t) => {
  const { origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const offset = (page) =>
    page.evaluate(() => document.body.getBoundingClientRect().top + scrollY);
  const settled = (page) =>
    page.waitForFunction(() => document.body.style.transform === "");
  for (const [touch, reducedMotion] of [
    [false, "no-preference"],
    [true, "no-preference"],
    [false, "reduce"],
  ]) {
    const page = await browser.newPage({
      viewport: { width: touch ? 390 : 1280, height: 800 },
      hasTouch: touch,
      isMobile: touch,
      reducedMotion,
    });
    await page.goto(origin + "/en");
    await page.waitForLoadState("networkidle");
    if (touch) {
      const cdp = await page.context().newCDPSession(page);
      const send = (type, y) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: y ? [{ x: 200, y }] : [],
        });
      await send("touchStart", 200);
      for (let y = 220; y <= 460; y += 20) await send("touchMove", y);
      await page.waitForFunction(
        () => document.body.getBoundingClientRect().top > 40,
      );
      await send("touchEnd");
    } else {
      await page.mouse.move(600, 400);
      await page.mouse.wheel(0, 600);
      await page.waitForFunction(() => scrollY > 300);
      assert.equal(await offset(page), 0);
      await page.mouse.wheel(0, -600);
      await page.waitForFunction(() => scrollY === 0);
      await page.mouse.wheel(0, -400);
      if (reducedMotion === "reduce") {
        await page.waitForTimeout(300);
        assert.equal(await offset(page), 0);
      } else
        await page.waitForFunction(
          () => document.body.getBoundingClientRect().top > 40,
        );
    }
    if (process.env.DESIGN_SHOTS && reducedMotion !== "reduce")
      await page.screenshot({
        path: process.env.DESIGN_SHOTS + "/pull-" + touch + ".png",
      });
    await settled(page);
    assert.equal(await offset(page), 0);
    await page.close();
  }
});
