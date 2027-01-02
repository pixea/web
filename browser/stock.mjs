import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff count stock, order what runs low and receive it", async (t) => {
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

  await db
    .prepare(
      `INSERT INTO product(id,name,status,materialRules)
      VALUES('stocked','{"sk":"Fotografie na papieri","en":"Paper prints"}','active',?)`,
    )
    .bind(
      JSON.stringify([
        {
          name: "Lesklý papier 102 mm",
          unit: "m",
          quantity: 0.15,
          unitCost: 0.31,
          choices: [],
        },
        {
          name: "Obálka",
          unit: "ks",
          quantity: 1,
          unitCost: 0.08,
          choices: [],
        },
      ]),
    )
    .run();
  const entries = [
    { name: "Lesklý papier 102 mm", unit: "m", quantity: 120, unitCost: 0.31 },
  ];
  const record = JSON.stringify([{ itemId: "a", cents: 3720, entries }]);
  await db
    .prepare(
      `INSERT INTO "order"(id,email,total,reference,status,paid,created,updated,snapshot,materialEstimates,materialActuals)
      VALUES('big','buyer@example.invalid',1,'2601001201','processed',1,?1,?1,?2,?3,?3)`,
    )
    .bind(
      new Date().toISOString(),
      JSON.stringify({
        locale: "sk",
        lines: [
          {
            item: {
              id: "a",
              productId: "stocked",
              size: { dimensions: [100, 150] },
              configuration: [],
              files: { pieces: 1, items: [{ id: "f", name: "f.jpg" }] },
            },
            name: { sk: "Fotografie", en: "Prints" },
            options: { sk: [], en: [] },
            perPhoto: true,
            quantity: 800,
            cents: 100,
          },
        ],
        checkout: {
          email: "buyer@example.invalid",
          recipient: "Jana Vzorová",
          payment: "transfer",
          delivery: "courier",
        },
        destination: "Testovacia 1, 811 01 Bratislava, SK",
      }),
      record,
    )
    .run();

  const buyer = await visit("customer");
  await buyer.goto("/sk/material");
  assert.match(buyer.url(), /\/sk\/auth/);

  const page = await visit("admin");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const main = page.locator("main");
  await page.goto("/sk/material");
  await main.getByText("Nespočítané").first().waitFor();
  await shot(page, "uncounted");

  await main.getByRole("link", { name: "Inventúra" }).click();
  await main.getByRole("button", { name: "Uložiť" }).click();
  await main.getByText("Vyplňte aspoň jeden riadok.").waitFor();
  await main.getByLabel("Lesklý papier 102 mm, množstvo").fill("38,5");
  await main.getByLabel("Obálka, množstvo").fill("500");
  await shot(page, "count");
  await main.getByRole("button", { name: "Uložiť" }).click();
  await page.waitForURL(origin + "/sk/material");

  const row = main.getByRole("row", { name: /Lesklý papier/ });
  await row.getByText("38,5 m").waitFor();
  await row.getByText("objednávky minú 120 m").waitFor();
  await row.getByText("Dochádza").waitFor();
  await main
    .getByRole("row", { name: /Obálka/ })
    .getByText("Dosť")
    .waitFor();
  await row.getByRole("button", { name: /^Upraviť/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Dodávateľ/).fill("Dodávateľ Vzor");
  await dialog.getByLabel(/^Dodanie trvá/).fill("3");
  await dialog.getByLabel(/^Jedno balenie má/).fill("100");
  await dialog.getByRole("button", { name: "Uložiť" }).click();
  await dialog.waitFor({ state: "detached" });
  await main.getByText("1 × 100 m Lesklý papier 102 mm").waitFor();
  await page
    .getByRole("navigation", { name: "Administrácia" })
    .getByRole("link", { name: "Materiál 1" })
    .waitFor();
  await shot(page, "low");

  // Production sees the same shortage.
  await page.goto("/sk/objednavky/vyroba");
  await main.getByText("nestačí, máte 38,5 m").waitFor();
  await main.getByRole("link", { name: "Zásoby materiálu" }).click();
  await main.getByRole("button", { name: "Označiť ako objednané" }).click();
  await main.getByRole("heading", { name: "Na ceste" }).waitFor();
  await main.getByText("Teraz netreba nič objednať.").waitFor();
  await shot(page, "ordered");

  await main.getByRole("link", { name: "Prijať dodávku" }).click();
  await main.getByLabel("Lesklý papier 102 mm, prišlo").fill("100");
  await main.getByLabel("Lesklý papier 102 mm, cena za m").fill("0,33");
  await shot(page, "delivery");
  await main.getByRole("button", { name: "Uložiť" }).click();
  await page.waitForURL(origin + "/sk/material");
  await row.getByText("138,5 m").waitFor();
  await row.getByText("0,33").waitFor();
  assert.equal(
    await main.getByRole("heading", { name: "Na ceste" }).count(),
    0,
  );
  await main.getByText("Posledné dodávky a inventúry").click();
  await main.getByText("+ 100 m Lesklý papier 102 mm").waitFor();
  await page.goto("/en/materials");
  await main
    .getByText("Running low")
    .or(main.getByText("Enough"))
    .first()
    .waitFor();
});
