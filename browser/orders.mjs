import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff filter, export and move orders, and leave notes for the team", async (t) => {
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
        `INSERT INTO "order"(id,reference,email,status,paid,total,created,updated,snapshot,materialEstimates,cancelledAt)
        VALUES(?1,?2,?3,?4,?5,2900,?6,?6,?7,?8,?9)`,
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
  await add(1, { paid: true });
  await add(2, {});
  await add(3, { status: "processed", payment: "collection" });
  await add(4, { status: "delivered", paid: true });
  await add(5, { cancelled: true });
  await add(6, { delivery: "zbox", paid: true });

  const buyer = await visit("customer");
  assert.equal((await buyer.request.get("/api/staff/orders")).status(), 404);

  const page = await visit("admin");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const main = page.locator("main");
  const orders = () =>
    main
      .locator("a[data-order]")
      .evaluateAll((links) => links.map((link) => link.textContent.at(-1)));
  await page.goto("/sk/objednavky");
  assert.deepEqual(await orders(), ["1", "2", "6", "3"]);
  await main.getByRole("link", { name: "Čaká na kontrolu 3" }).waitFor();
  await shot(page, "orders");

  await main.getByLabel("Platba").selectOption("paid");
  await page.waitForURL(/payment=paid/);
  await main.locator("a[data-order]").nth(2).waitFor({ state: "detached" });
  assert.deepEqual(await orders(), ["1", "6"]);
  await main.getByLabel("Doručenie").selectOption("zbox");
  await page.waitForURL(/delivery=zbox/);
  await main.locator("a[data-order]").nth(1).waitFor({ state: "detached" });
  const csv = await (
    await page.request.get(
      await main.getByRole("link", { name: "Exportovať" }).getAttribute("href"),
    )
  ).text();
  assert.equal(csv.split("\r\n").length, 2);
  assert.match(
    csv,
    /"2601001006";"2026-12-06";"Jana Vzorová";"Fotografie";"24"/,
  );
  await main.getByRole("button", { name: "Zrušiť filtre" }).click();
  await main.locator("a[data-order]").nth(3).waitFor();

  // Two at once, and each can still be taken back.
  await main.getByLabel("Vybrať #2601001001").check();
  await main.getByLabel("Vybrať #2601001003").check();
  await main.getByText("Naraz posuniete iba").waitFor();
  await main.getByLabel("Vybrať #2601001003").uncheck();
  await main.getByLabel("Vybrať #2601001002").check();
  await shot(page, "orders-selected");
  await main.getByRole("button", { name: "Posunúť: Vo výrobe" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Zmeniť stav" })
    .click();
  await main.getByRole("link", { name: "Vo výrobe 3" }).waitFor();
  assert.equal(
    (
      await db
        .prepare(
          "SELECT count(*) n FROM outbox WHERE staff=0 AND status='processed' AND sent IS NULL",
        )
        .first()
    ).n,
    2,
  );
  await main.getByRole("link", { name: "Zrušené" }).click();
  await main.locator("a[data-order]").nth(1).waitFor({ state: "detached" });
  assert.deepEqual(await orders(), ["5"]);

  await page.goto("/sk/objednavky/order-2");
  await main.getByText(/5 objednávok · zaplatené spolu/).waitFor();
  await main.getByRole("button", { name: /^30 %/ }).waitFor();
  await main
    .getByRole("link", { name: "Novšia otvorená objednávka" })
    .waitFor();
  const note = main.getByRole("textbox", { name: "Poznámka pre tím" });
  await note.fill("Zákazník chce tmavší okraj.");
  await shot(page, "order");
  await main.getByRole("button", { name: "Uložiť", exact: true }).click();
  await page.locator(".toast-message", { hasText: "Uložené" }).waitFor();
  await page.reload();
  assert.equal(await note.inputValue(), "Zákazník chce tmavší okraj.");
  await main.getByRole("button", { name: "Vrátiť späť" }).click();
  await main
    .locator("#status [aria-current=step]")
    .getByText("Čaká na kontrolu")
    .waitFor();
});
