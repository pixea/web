import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { language, startShop } from "./local.mjs";

test("the public catalog follows availability, language and product identity", async (t) => {
  const { db, origin, close, mail } = await startShop({ catalog: false });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL: origin });
  page.setDefaultTimeout(9000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const main = page.locator("main");
  const checkWidth = async () => {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  };
  const en = {
    home: "/en",
    order: "/en/order",
    contact: "/en/contact",
    product: "/en/product/",
    slug: "prints",
    item: "Small print",
    second: "Large print",
    language: "Slovenčina",
    notFound: "Page not found",
    details: "On paper",
  };
  const sk = {
    home: "/sk",
    order: "/sk/objednavka",
    contact: "/sk/kontakt",
    product: "/sk/produkt/",
    slug: "fotky",
    item: "Malá fotografia",
    second: "Veľká fotografia",
    language: "English",
    notFound: "Stránka nebola nájdená",
    details: "Na papieri",
  };

  for (const [locale, other] of [
    [en, sk],
    [sk, en],
  ]) {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(locale.home);
    assert.equal(await page.locator(`a[href="${locale.order}"]`).count(), 0);
    await main.locator(`a[href="${locale.contact}"]`).click();
    // The home page shows the same address, so wait for the page itself.
    await page.waitForURL(locale.contact);
    await main.locator('a[href^="mailto:"]').waitFor();
    assert.equal(
      await main.locator('a[href^="mailto:"]').getAttribute("href"),
      await page.locator('footer a[href^="mailto:"]').getAttribute("href"),
    );
    await language(page, locale.language);
    await page.waitForURL(other.contact);
    await checkWidth();
    await page.goto(locale.home + "/missing/path");
    await main.getByRole("heading", { name: locale.notFound }).waitFor();
  }

  for (const [id, status, suffix, image, price] of [
    ["one", "active", "", "photo.jpg", "files.totalPieces * 3.14"],
    ["two", "active", "-2", "missing.jpg", "files.totalPieces * 2"],
    ["draft", "draft", "-draft", "photo.jpg", "files.totalPieces * 4"],
    ["missing", "active", "-incomplete", "", ""],
  ]) {
    const field = (key) => JSON.stringify({ en: en[key], sk: sk[key] });
    await db
      .prepare(
        `INSERT INTO product (id, name, slug, size, status, files, pricing, image, description)
      VALUES (?, ?, ?, '{"options":[{"dimensions":[100,150]}]}', ?, '{"piecePerFile":true}', ?, ?, ?)`,
      )
      .bind(
        id,
        field(suffix ? "second" : "item"),
        JSON.stringify({ en: en.slug + suffix, sk: sk.slug + suffix }),
        status,
        JSON.stringify({ formula: price }),
        image,
        field("details"),
      )
      .run();
  }
  for (const [locale, other] of [
    [en, sk],
    [sk, en],
  ]) {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 840 });
      await page.goto(locale.home);
      if (width === 360) {
        await page.setViewportSize({ width: 320, height: 1180 });
        const range = main.locator(".range").first();
        await range.scrollIntoViewIfNeeded();
        await range.evaluate(async (el) => {
          await document.fonts.ready;
          await Promise.all(
            el.getAnimations({ subtree: true }).map((a) => a.finished),
          );
        });
        await checkWidth();
        if (process.env.RANGE_SHOTS)
          await range.screenshot({
            path: process.env.RANGE_SHOTS + locale.home + "-320.png",
            animations: "disabled",
          });
        await page.setViewportSize({ width, height: 840 });
      }
      await checkWidth();
      assert.equal(
        await main
          .locator(`a[href^="${locale.product}"]`)
          .evaluateAll((links) => new Set(links.map((a) => a.href)).size),
        2,
      );
      // The main button goes straight to choosing a product.
      await main.locator(`a[href="${locale.order}"]`).first().waitFor();
      const menu = width < 1000 ? "Menu" : /Products|Produkty/;
      await page.getByRole("button", { name: menu }).click();
      if (width >= 1000) {
        // The products span the page and hang right under the header.
        const menu = page.getByRole("dialog");
        await menu.evaluate((el) =>
          Promise.all(el.getAnimations().map((a) => a.finished)),
        );
        assert.equal(
          await menu.evaluate((el) => getComputedStyle(el).borderTopWidth),
          "1px",
        );
        const panel = await menu.boundingBox();
        const header = await page.locator("header").first().boundingBox();
        assert.deepEqual([panel.x, panel.width], [0, width]);
        assert.ok(Math.abs(panel.y - header.y - header.height) <= 1);
        const picture = menu.locator("img").first();
        await picture.hover();
        await picture.evaluate((el) =>
          Promise.all(el.getAnimations().map((a) => a.finished)),
        );
        assert.equal(
          await picture.evaluate(
            (el) => new DOMMatrix(getComputedStyle(el).transform).a,
          ),
          1.04,
        );
        await page.emulateMedia({ reducedMotion: "reduce" });
        assert.equal(
          await picture.evaluate((el) => getComputedStyle(el).transform),
          "none",
        );
        await page.emulateMedia({ reducedMotion: "no-preference" });
      }
      await page.getByRole("dialog").getByText(locale.item).click();
      await page.waitForURL(locale.product + locale.slug);
      await main.getByRole("heading", { name: locale.item }).waitFor();
      await checkWidth();
      const detail = await main.innerText();
      assert.equal(detail.split(locale.details).length, 2);
      assert.match(detail, /10 × 15 cm/);
      assert.match(detail, locale === en ? /From €3\.14/ : /Od 3,14\s€/);
      assert.doesNotMatch(detail, /totalPieces/);
      assert.equal(
        await main
          // A slider only changes a picture, it orders nothing.
          .locator("input:not([type=range]),select,textarea")
          .filter({ visible: true })
          .count(),
        0,
      );
      // The second one stays within reach while a phone scrolls.
      const entries = main.locator('a[href*="?productId="]');
      assert.equal(await entries.count(), 2);
      assert.equal(
        await entries.nth(0).getAttribute("href"),
        await entries.nth(1).getAttribute("href"),
      );
      const entry = entries.first();
      assert.match(await entry.getAttribute("href"), /\?productId=one$/);
      await language(page, locale.language);
      await page.waitForURL(other.product + other.slug);
      await main.getByRole("link", { name: other.second }).click();
      await page.waitForURL(other.product + other.slug + "-2");
      assert.equal(await main.locator('img[src*="missing"]').count(), 0);
      assert.match(await entry.getAttribute("href"), /\?productId=two$/);
      await entry.click();
      // The product page has a file input of its own for trying a size.
      await page.waitForURL(/\?productId=two$/);
      await main
        .locator('input[type="file"]')
        .first()
        .waitFor({ state: "attached" });
      assert.equal(new URL(page.url()).searchParams.get("productId"), "two");
    }
    await page.goto(locale.product + locale.slug + "-draft");
    await main.getByRole("heading", { name: locale.notFound }).waitFor();
  }
  await db
    .prepare("UPDATE product SET status = 'draft' WHERE id = 'one'")
    .run();
  await page.goto(sk.product + sk.slug);
  await main.getByRole("heading", { name: sk.notFound }).waitFor();
  await db
    .prepare("UPDATE product SET status = 'draft' WHERE id = 'two'")
    .run();
  for (const locale of [sk, en]) {
    for (const url of [locale.home, locale.order]) {
      await page.goto(url);
      await main.locator(`a[href="${locale.contact}"]`).waitFor();
      assert.equal(await main.locator('input[type="file"]').count(), 0);
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(mail, []);
});

test("keyboard and phone users can reach a print in either language", async (t) => {
  const { origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  for (const [locale, width, selection, target] of [
    ["sk", 320, "/sk/objednavka/vyber", "/sk/objednavka/polozka/"],
    ["en", 1440, "/en/order/selection", "/en/order/item/"],
  ]) {
    const page = await browser.newPage({
      baseURL: origin,
      viewport: { width, height: 680 },
      reducedMotion: "reduce",
      colorScheme: width === 320 ? "dark" : "light",
    });
    await page.goto("/" + locale);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("href"), "#main");
    await page.keyboard.press("Enter");
    await page.locator("main:focus").waitFor();
    await page.keyboard.press("Tab");
    assert.ok((await page.locator("main a:focus").boundingBox()).y > 60);
    assert.equal(
      await page
        .locator(
          "footer a[href*='tlac-fotografii'],footer a[href*='photo-print']",
        )
        .count(),
      1,
    );
    if (width === 320) {
      await page.getByRole("button", { name: "Menu" }).click();
      await page.getByRole("button", { name: "Zavrieť menu" }).click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    }
    await page.goto(selection);
    await page.locator("main button:has(img)").click();
    await page.waitForURL((url) => url.pathname.startsWith(target));
    await page
      .locator('input[type="file"]')
      .first()
      .waitFor({ state: "attached" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.close();
  }
});

test("return home from a missing link and retry the same page after a server error", async (t) => {
  const { db, origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const setDescription = (description) =>
    db
      .prepare("UPDATE product SET description=? WHERE id='sample'")
      .bind(JSON.stringify({ en: description, sk: description }))
      .run();

  for (const [locale, width, path, title, retry] of [
    ["sk", 390, "/sk/produkt/tlac-fotografii", "Fotografia", "Skúsiť znova"],
    ["en", 1440, "/en/product/photo-print", "Photo print", "Try again"],
  ]) {
    const page = await browser.newPage({
      baseURL: origin,
      viewport: { width, height: width === 390 ? 844 : 970 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(9000);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    const main = page.locator("main");
    const home = "/" + locale;
    const capture = async (name) => {
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (!process.env.RECOVERY_SHOTS) return;
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: process.env.RECOVERY_SHOTS + "/" + locale + "-" + name + ".png",
        animations: "disabled",
        fullPage: true,
      });
    };
    const missing = await page.goto(home + "/missing/path");
    assert.equal(missing.status(), 404);
    const returnHome = main.locator('a[href="' + home + '"]');
    await returnHome.waitFor();
    await capture("missing");
    await returnHome.click();
    await page.waitForURL(home);

    await setDescription(42);
    const failure = await page.goto(path);
    assert.equal(failure.status(), 500);
    const button = main.getByRole("button", { name: retry });
    await button.waitFor();
    await returnHome.waitFor();
    await capture("error");

    await setDescription("");
    await button.focus();
    await page.keyboard.press("Enter");
    await main.getByRole("heading", { name: title, exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, path);
    await main
      .locator("img")
      .first()
      .evaluate((image) => image.decode());
    await capture("recovered");
    await page.close();
  }
});

test("the starting price is attainable and never guesses a configurable quote", async (t) => {
  const { db, origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL: origin });
  const main = page.locator("main");
  const sizes = {
    options: [{ dimensions: [300, 400] }, { dimensions: [100, 150] }],
  };
  const options = [
    {
      type: "radio-card",
      id: "finish",
      name: { en: "Finish", sk: "Povrch" },
      options: ["Matte", "Gloss"].map((id) => ({
        id,
        name: { en: id, sk: id },
        price: { cost: 1, margin: 0, type: "fixed" },
      })),
    },
  ];
  for (const [formula, min, price] of [
    ["size.area * 2 + files.totalPieces * 0.25", 1, "From €3.25"],
    ["files.count * 1.50", 1, "From €1.50"],
    ["files.count * 1.50", 3, null],
    ["files.totalPieces * 2 + configTotals.cost", 1, null],
    ["10 - files.totalPieces", 1, null],
    ["size.width * 0", 1, null],
    ["size.area +", 1, null],
  ]) {
    await db
      .prepare(
        "UPDATE product SET size=?, configuration=?, pricing=?,files=? WHERE id='sample'",
      )
      .bind(
        JSON.stringify(sizes),
        JSON.stringify(options),
        JSON.stringify({ formula }),
        JSON.stringify({ piecePerFile: true, min }),
      )
      .run();
    const response = await page.goto("/en/product/photo-print");
    assert.equal(response.status(), 200);
    const text = await main.innerText();
    assert.match(text, /Glossy or matte\?/);
    assert.equal(await main.locator(".product-options").count(), 0);
    if (price) assert.ok(text.includes(price), text);
    else assert.doesNotMatch(text, /From|€/);
    assert.doesNotMatch(text, /configTotals|files\.count/);
  }
});

test("links to a section show its heading and closing a header menu keeps the place", async (t) => {
  const { origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.goto(origin + "/en");
    await page.waitForLoadState("networkidle");
    const header = page.locator("header").first();
    const phone = width < 768;
    // The second click asks for the same address again.
    for (let visit = 0; visit < 2; visit++) {
      if (phone) await header.getByRole("button", { name: "Menu" }).click();
      await (phone ? page.getByRole("dialog") : header.getByRole("navigation"))
        .getByRole("link", { name: "How it works" })
        .click();
      if (phone) await page.getByRole("dialog").waitFor({ state: "detached" });
      await page.waitForTimeout(400);
      const [bar, title] = await Promise.all([
        header.boundingBox(),
        page.locator("#how h2").boundingBox(),
      ]);
      assert.ok(title.y >= bar.y + bar.height, "The header covers the title");
      assert.ok(title.y < 200, "The title is too far down");
      await page.evaluate(() => scrollTo(0, 2000));
    }
    await header.getByRole("button", { name: /^Language/ }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => scrollY), 2000);
    await page.close();
  }
});

test("the homepage opens the listed magnet, keeping its own order ID and finishes", async (t) => {
  const { db, origin, close } = await startShop({ preview: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  await db
    .prepare(
      `INSERT INTO product
    (id, name, slug, size, status, files, pricing, image, configuration)
    SELECT 'magnets', '{"sk":"Magnetky","en":"Photo magnets"}',
      '{"sk":"magnetky","en":"photo-magnets"}', size, 'draft', files, pricing,
      image, configuration FROM product WHERE id='sample'`,
    )
    .run();
  const page = await browser.newPage({
    baseURL: origin,
    reducedMotion: "reduce",
  });
  const tile = page.locator('.range[data-kind="magnet"]');
  await page.goto("/sk");
  assert.equal(await tile.count(), 0);
  await page.goto("/sk/produkt/magnetky");
  await page.getByRole("heading", { name: "Stránka nebola nájdená" }).waitFor();
  await db
    .prepare("UPDATE product SET status = 'active' WHERE id = 'magnets'")
    .run();
  for (const [locale, width, path, title] of [
    ["sk", 390, "/sk/produkt/magnetky", "Magnetky"],
    ["en", 1360, "/en/product/photo-magnets", "Photo magnets"],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/" + locale);
    assert.equal(await tile.count(), 1);
    assert.equal(await page.locator('.range[data-kind="paper"]').count(), 1);
    await tile.getByRole("link").click();
    await page.waitForURL(path);
    await page.getByRole("heading", { name: title, level: 1 }).waitFor();
    assert.equal(
      await page
        .locator('.turn-print [data-material="magnet"] .p3-side')
        .count(),
      4,
    );
    assert.equal(
      await page.locator('.finish-print [data-material="magnet"]').count(),
      2,
    );
    await page.getByRole("slider").press("ArrowRight");
    await page.locator('.room-print[data-product="magnet"]').waitFor();
    const order = page.locator('.product-intro a[href$="?productId=magnets"]');
    await order.click();
    await page.waitForURL(/\?productId=magnets$/);
    await page
      .locator('main input[type="file"]')
      .first()
      .waitFor({ state: "attached" });
  }
});
