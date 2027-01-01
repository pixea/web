import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff arrange products, show them and set a price per size", async (t) => {
  const { db, origin, close } = await startShop({
    checkout: true,
  });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  async function visit(role) {
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
      colorScheme: process.env.REVIEW_DARK ? "dark" : "light",
    });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await db
      .prepare("INSERT INTO user(id,email,emailVerified) VALUES(?,?,1)")
      .bind(role, role + "@example.invalid")
      .run();
    await assignRole(db, role, role);
    await db
      .prepare("INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)")
      .bind(role, role, Date.now() + 1e7)
      .run();
    await context.addCookies([
      { name: "authjs.session-token", value: role, url: origin },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    return page;
  }
  async function shot(page, name) {
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " overflows at " + width,
      );
      if (process.env.REVIEW_SHOTS && width > 320) {
        await page.waitForTimeout(250);
        await page.screenshot({
          path: `${process.env.REVIEW_SHOTS}/${name}-${width}.png`,
          fullPage: true,
          animations: "disabled",
        });
      }
    }
  }

  const page = await visit("admin");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await db
    .prepare(
      "UPDATE product SET size=?,pricing=?,materialRules=?,image='photo.jpg',created='2026-01-02T00:00:00Z' WHERE id='sample'",
    )
    .bind(
      JSON.stringify({
        options: [
          { dimensions: [100, 150], common: true },
          { dimensions: [200, 300] },
        ],
      }),
      JSON.stringify({ formula: "files.totalPieces * size.area" }),
      JSON.stringify([
        { name: "Papier", unit: "ks", quantity: 1, unitCost: 0.6, choices: [] },
      ]),
    )
    .run();
  await db
    .prepare(
      `INSERT INTO product (id,name,slug,size,status,files,created)
      VALUES ('panel','{"en":"Panel","sk":"Panel"}','{"en":"panel","sk":"panel"}',
      '{"options":[{"dimensions":[200,300]}]}','draft','{"piecePerFile":true}','2026-01-01T00:00:00Z')`,
    )
    .run();
  const main = page.locator("main");
  const cards = main.locator("[data-product]");
  const order = () =>
    cards.evaluateAll((list) => list.map((card) => card.dataset.product));
  await page.goto("/sk/produkty");
  assert.deepEqual(await order(), ["sample", "panel"]);
  assert.match(await cards.first().innerText(), /od\s1,50[^]*60\s%/);
  await shot(page, "products");

  // Something nobody could order stays hidden and says why.
  await cards.nth(1).getByRole("switch").click();
  await page
    .locator(".toast-viewport li", { hasText: "cena niektorého rozmeru" })
    .waitFor();
  const shown = (id) =>
    db
      .prepare("SELECT status FROM product WHERE id=?")
      .bind(id)
      .first("status");
  assert.equal(await shown("panel"), "draft");

  const [from, to] = await Promise.all(
    [0, 1].map((i) =>
      cards
        .nth(i)
        .getByRole("button", { name: /^Presunúť/ })
        .boundingBox(),
    ),
  );
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 20, { steps: 8 });
  await page.mouse.up();
  await page.getByText("Poradie je uložené").first().waitFor();
  assert.deepEqual(await order(), ["panel", "sample"]);
  await page.reload();
  assert.deepEqual(await order(), ["panel", "sample"]);
  await cards
    .first()
    .getByRole("button", { name: /^Presunúť/ })
    .press("ArrowRight");
  await page.getByText("Poradie je uložené").first().waitFor();
  assert.deepEqual(await order(), ["sample", "panel"]);

  await main
    .getByRole("link", { name: /^Upraviť/ })
    .first()
    .click();
  await page.waitForURL("**/produkty/sample");
  await main
    .getByRole("button", { name: "Nastaviť cenu pre každý rozmer" })
    .click();
  await main.getByText("Neuložené zmeny").waitFor();
  const prices = main.getByLabel("Cena (€)");
  assert.equal(await prices.first().inputValue(), "1.5");
  assert.equal(await prices.last().inputValue(), "6");
  await prices.first().fill("0.9");
  await main.getByRole("button", { name: /^33,3 %/ }).waitFor();
  await main.getByLabel("Zmeniť všetky ceny o").fill("10");
  await main.getByRole("button", { name: "Prepočítať" }).click();
  assert.equal(await prices.last().inputValue(), "6.6");
  await shot(page, "product");
  await main.getByRole("button", { name: "Základ", exact: true }).click();
  await main.getByLabel("Popis (SK)").fill("Matné aj lesklé fotky.");
  await shot(page, "product-basics");
  await main.getByRole("button", { name: "Uložiť", exact: true }).click();
  await main.getByText("Uložené", { exact: true }).waitFor();
  const saved = await db
    .prepare("SELECT * FROM product WHERE id='sample'")
    .first();
  assert.deepEqual(
    JSON.parse(saved.size).options.map(({ price }) => price),
    [0.99, 6.6],
  );
  assert.match(saved.description, /lesklé fotky/);
  assert.equal(saved.status, "active");

  await page.goto("/sk/produkty");
  await cards.first().getByRole("switch").click();
  await cards.first().getByText("Skrytý pred zákazníkmi").waitFor();
  assert.equal(await shown("sample"), "draft");
});
