import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff see what a customer ordered, paid and still owes", async (t) => {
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

  const add = (n, { status = "new", ...extra }) =>
    db
      .prepare(
        `INSERT INTO "order"(userId,id,reference,email,status,paid,total,created,updated,snapshot,materialEstimates,cancelledAt)
        VALUES((SELECT id FROM user WHERE id='customer'),?1,?2,?3,?4,?5,2900,?6,?6,?7,?8,?9)`,
      )
      .bind(
        "order-" + n,
        "260100100" + n,
        extra.email ?? "jana@example.invalid",
        status,
        Number(extra.paid ?? 0),
        "2026-12-0" + n + "T10:00:00.000Z",
        JSON.stringify({
          locale: "sk",
          lines: [
            {
              item: {
                id: "a",
                productId: extra.product ?? "prints",
                size: { dimensions: [100, 150] },
                configuration: [],
                files: { pieces: 1, items: [] },
              },
              name: { sk: "Fotografie", en: "Photo prints" },
              options: { sk: ["Lesklý papier"], en: ["Glossy"] },
              perPhoto: true,
              quantity: 24,
              cents: 2400,
            },
          ],
          checkout: {
            email: "jana@example.invalid",
            recipient: "Jana Vzorová",
            phone: "+421 900 123 456",
            payment: extra.payment ?? "transfer",
            delivery: extra.delivery ?? "courier",
          },
          destination: "Testovacia 1, 811 01 Bratislava, SK",
          deliveryFee: 500,
          paymentFee: 0,
          total: 2900,
        }),
        JSON.stringify([
          {
            itemId: "a",
            entries: [
              {
                name: "Papier",
                unit: "ks",
                quantity: 24,
                unitCost: 0.7,
                kind: "material",
              },
            ],
            cents: 1680,
          },
        ]),
        extra.cancelled ? Date.now() : null,
      )
      .run();
  await visit("customer");
  await add(1, { paid: true });
  await add(2, {});
  await add(3, { status: "delivered", paid: true });
  await add(4, { cancelled: true });

  const page = await visit("admin");
  await db
    .prepare(
      "INSERT INTO customerPrice(userId,productId,percent,revision,changedBy) SELECT 'customer',id,20,'r1','admin' FROM product LIMIT 1",
    )
    .run();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const main = page.locator("main");
  await page.goto("/sk/pouzivatelia");
  const row = main
    .getByRole("row")
    .filter({ hasText: "customer@example.invalid" });
  assert.match(await row.innerText(), /3[^]*58,00/);
  await shot(page, "customers");
  await main.getByRole("link", { name: /^Vracajúci sa 1/ }).click();
  await page.waitForURL(/group=returning/);
  await row.waitFor();
  const csv = await (
    await page.request.get(
      await main.getByRole("link", { name: "Exportovať" }).getAttribute("href"),
    )
  ).text();
  assert.match(csv, /"customer@example.invalid";"[^"]*";"3";"58.00"/);

  await row.getByRole("link").first().click();
  await page.waitForURL("**/sk/pouzivatelia/customer");
  const stats = await main.locator("dl").first().innerText();
  assert.match(stats, /3[^]*58,00[^]*29,00[^]*29,00/);
  await main.locator("#prices").getByText(/−20/).first().waitFor();
  await shot(page, "customer");
  await main
    .getByRole("textbox", { name: "Poznámka pre tím" })
    .fill("Vyzdvihuje osobne v piatok.");
  await main
    .locator(".card[data-tone=note]")
    .getByRole("button", { name: "Uložiť" })
    .click();
  await page.locator(".toast-message", { hasText: "Uložené" }).waitFor();
  await page.goto("/sk/objednavky?stage=any&customer=customer");
  assert.equal(await main.locator("a[data-order]").count(), 4);
  await page.goto("/sk/pouzivatelia/customer");
  await main.getByRole("link", { name: "Napísať" }).click();
  await page.waitForURL(/write=1/);
});
