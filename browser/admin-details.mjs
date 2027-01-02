import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

const iban = "SK5983300000000000000001";
const today = new Intl.DateTimeFormat("sv", {
  timeZone: "Europe/Bratislava",
}).format(new Date());

test("staff put problems off, add a customer, hand over a cart and restore a product", async (t) => {
  const { db, origin, close } = await startShop({
    checkout: true,
    statement: () => ({
      accountStatement: {
        info: { iban, currency: "EUR" },
        transactionList: {
          transaction: [
            {
              column22: { value: 9 },
              column0: { value: today + "+0100" },
              column1: { value: 13.9 },
              column14: { value: "EUR" },
              column5: { value: "77" },
              column10: { value: "KOVAC JAN" },
              column16: { value: "fotky Pixea" },
            },
          ],
        },
      },
    }),
  });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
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
    .prepare(
      "INSERT INTO user(id,name,email,emailVerified) VALUES('admin','Eva Vzorová','admin@example.invalid',1)",
    )
    .run();
  await assignRole(db, "admin", "admin");
  await db
    .prepare(
      "INSERT INTO session(sessionToken,userId,expires) VALUES('admin','admin',?)",
    )
    .bind(Date.now() + 1e7)
    .run();
  await context.addCookies([
    { name: "authjs.session-token", value: "admin", url: origin },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const main = page.locator("main");
  const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
  async function shot(name) {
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

  for (const [n, days, total, recipient] of [
    [1, 0, 2900, "Jana Vzorová"],
    [2, 2, 1390, "Ján Kováč"],
    [3, 4, 1390, "Anna Malá"],
    [4, 9, 2000, "Anna Malá"],
  ])
    await db
      .prepare(
        `INSERT INTO "order"(id,reference,email,status,total,created,updated,snapshot) VALUES(?1,?2,'a@example.invalid','new',?3,?4,?4,?5)`,
      )
      .bind(
        "order-" + n,
        "260100200" + n,
        total,
        ago(days),
        JSON.stringify({
          locale: "sk",
          lines: [
            {
              item: {
                id: "a",
                productId: "prints",
                size: { dimensions: [100, 150] },
                configuration: [],
                files: { pieces: 1, items: [] },
              },
              name: { sk: "Fotografie", en: "Photo prints" },
              options: { sk: [], en: [] },
              perPhoto: true,
              quantity: 10,
              cents: total,
            },
          ],
          checkout: {
            email: "a@example.invalid",
            recipient,
            phone: "+421 900 123 456",
            payment: "transfer",
            delivery: "courier",
          },
          destination: "Testovacia 1, 811 01 Bratislava, SK",
          bank: { iban },
          deliveryFee: 0,
          paymentFee: 0,
          total,
        }),
      )
      .run();
  await db
    .prepare(
      "INSERT INTO bankSync(source,cursor,lastSync) VALUES('fio:verified','ok',?1),('fio:complete','ok',?1)",
    )
    .bind(ago(0))
    .run();

  // The dashboard adds the last seven days up and compares them.
  await page.goto("/sk/prehlad");
  const revenue = main.locator("[data-revenue]");
  await revenue.getByText("56,80 €", { exact: true }).waitFor();
  await revenue.getByText(/184 % viac/).waitFor();
  await shot("dashboard-week");

  // Two orders have the amount, only one has the name.
  await page.goto("/sk/objednavky/platby");
  await main.getByRole("button", { name: "Načítať nové pohyby" }).click();
  await page.getByText("Účet je načítaný.").first().waitFor();
  await main.getByText("Suma aj meno sedia s objednávkou 2601002002").waitFor();
  await main.getByText("KOVAC JAN").first().waitFor();
  await shot("payments-sender");

  // Put off, listed at the bottom and brought back.
  await page.goto("/sk/objednavky/pozornost");
  const before = await main
    .getByRole("button", { name: /^Odložiť do / })
    .count();
  assert.ok(before > 0);
  await main
    .getByRole("button", { name: /^Odložiť do / })
    .first()
    .click();
  await main.getByRole("heading", { name: "Odložené" }).waitFor();
  assert.equal(
    await main.getByRole("button", { name: /^Odložiť do / }).count(),
    before - 1,
  );
  await shot("put-off");
  await main
    .getByRole("button", { name: /^Vrátiť/ })
    .first()
    .click();
  await main
    .getByRole("heading", { name: "Odložené" })
    .waitFor({ state: "detached" });

  // Ready answers.
  await page.goto("/sk/nastavenia?section=replies");
  await main.getByRole("button", { name: "Pridať odpoveď" }).click();
  await main.getByLabel("Názov").fill("Kedy to príde");
  await main.getByLabel("Slovensky").fill("Posielame do dvoch dní.");
  await shot("replies");
  await main.getByRole("button", { name: "Uložiť", exact: true }).click();
  await page.getByText("Uložené").first().waitFor();
  await page.goto("/sk/objednavky/order-1");
  await main
    .getByLabel("Vložiť pripravenú odpoveď")
    .selectOption({ label: "Kedy to príde" });
  assert.equal(
    await main
      .locator("textarea")
      .evaluateAll((list) =>
        list.some(({ value }) => value === "Posielame do dvoch dní."),
      ),
    true,
  );

  // A saved view survives a reload.
  await page.goto("/sk/objednavky?stage=any");
  await main.getByLabel("Platba", { exact: true }).selectOption("unpaid");
  await main.getByRole("button", { name: "Uložiť tento pohľad" }).click();
  await main.getByLabel("Názov pohľadu").fill("Dlžníci");
  await main.getByRole("button", { name: "Uložiť", exact: true }).click();
  await shot("saved-view");
  await page.goto("/sk/objednavky");
  await main.getByRole("link", { name: "Dlžníci" }).click();
  await page.waitForURL(/payment=unpaid/);

  // A new customer, then the same email again.
  await page.goto("/sk/pouzivatelia");
  const dialog = page.getByRole("dialog");
  async function add(name) {
    await main.getByRole("button", { name: "Pridať zákazníka" }).click();
    await dialog.getByLabel("Meno").fill(name);
    await dialog.getByLabel("E-mail").fill("Nova@example.invalid");
    await dialog.getByRole("button", { name: "Pridať", exact: true }).click();
  }
  await add("Nová Zákazníčka");
  await page.waitForURL(/pouzivatelia\/[^/]+$/);
  const url = page.url();
  await page.goto("/sk/pouzivatelia");
  await add("Niekto iný");
  await dialog.getByText("už existuje").waitFor();

  // The cart a colleague prepared becomes the customer's.
  const cart = {
    id: crypto.randomUUID(),
    revision: 1,
    saved: new Date().toISOString(),
    items: [
      {
        id: crypto.randomUUID(),
        productId: "prints",
        size: { dimensions: [100, 150], unit: "mm" },
        configuration: [],
        files: {
          pieces: 1,
          items: [{ s3Key: "synthetic", name: "a.jpg", copies: 1 }],
        },
      },
    ],
  };
  await db
    .prepare("UPDATE user SET cart=? WHERE id='admin'")
    .bind(JSON.stringify(cart))
    .run();
  await page.goto(url);
  await main.getByText("Vo vašom košíku: 1 produkt").waitFor();
  await shot("handover");
  await main.getByRole("button", { name: "Odovzdať košík" }).click();
  await page
    .getByText(/^Košík je u zákazníka/)
    .first()
    .waitFor();
  const given = await db
    .prepare("SELECT cart FROM user WHERE email='nova@example.invalid'")
    .first("cart");
  assert.equal(JSON.parse(given).items[0].id, cart.items[0].id);
  assert.equal(
    await db.prepare("SELECT cart FROM user WHERE id='admin'").first("cart"),
    null,
  );

  // A product goes back to what it was.
  const { id, description } = await db
    .prepare("SELECT id,description FROM product LIMIT 1")
    .first();
  await page.goto("/sk/produkty/" + id);
  await main.getByRole("button", { name: "Základ", exact: true }).click();
  await main.getByLabel("Popis (SK)").fill("Omyl.");
  await main.getByRole("button", { name: "Uložiť", exact: true }).click();
  await main.getByText("Uložené", { exact: true }).waitFor();
  await page.reload();
  await main.getByRole("button", { name: "História", exact: true }).click();
  await main.getByText("Zmenené: popis").waitFor();
  await shot("product-history");
  await main.getByRole("button", { name: "Obnoviť pred zmenou" }).click();
  await page.waitForEvent("load");
  await main.getByRole("button", { name: "História", exact: true }).click();
  await assert.doesNotReject(
    main.getByRole("button", { name: "Obnoviť pred zmenou" }).nth(1).waitFor(),
  );
  assert.deepEqual(
    JSON.parse(
      await db
        .prepare("SELECT description FROM product WHERE id=?")
        .bind(id)
        .first("description"),
    ),
    JSON.parse(description),
  );

  // The accountant's copy.
  const stamp = "2026-11-10T12:15:00Z";
  await db.batch([
    db
      .prepare(
        `INSERT INTO "order"(id,reference,snapshot,total,email,status,paid,settledAt,settledCents,settledBy,created) VALUES('month','0000074124',?1,2800,'a@example.invalid','delivered',1,?2,2800,'fio:fio:60',?2)`,
      )
      .bind(
        JSON.stringify({
          total: 2800,
          lines: [],
          checkout: { payment: "transfer", email: "a@example.invalid" },
        }),
        stamp,
      ),
    db
      .prepare(
        "INSERT INTO bankMovement(id,source,booked,cents,currency,orderId,reason) VALUES('fio:60','fio',?,2800,'EUR','month','matched')",
      )
      .bind(stamp),
  ]);
  await page.goto("/sk/objednavky/uctovnictvo?period=2026-11");
  await main
    .getByRole("button", { name: "Označiť ako odoslané účtovníkovi" })
    .click();
  await main.getByRole("heading", { name: "Uložené mesiace" }).waitFor();
  await main.getByRole("button", { name: "Zrušiť označenie" }).waitFor();
  await shot("accounting-sent");
});
