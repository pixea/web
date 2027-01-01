import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff see what customers write about, correct it and set the reward", async (t) => {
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
      "INSERT INTO user(id,email,emailVerified) VALUES('jana','jana@example.invalid',1)",
    )
    .run();
  const names = {
    prints: { sk: "Fotografie", en: "Photo prints" },
    panel: { sk: "Panel", en: "Panel" },
  };
  const month = new Date().toISOString().slice(0, 7);
  async function respond(n, product, text, allowed, redeemed) {
    const id = "order-" + n;
    await db.batch([
      db
        .prepare(
          `INSERT INTO "order"(id,reference,email,userId,status,paid,total,created,updated,snapshot)
          VALUES(?1,?2,'jana@example.invalid','jana','delivered',1,2400,?3,?3,?4)`,
        )
        .bind(
          id,
          "260100120" + n,
          month + "-01T00:00:00.000Z",
          JSON.stringify({
            locale: "sk",
            lines: [
              {
                item: {
                  id: "a",
                  productId: product,
                  size: { dimensions: [100, 150] },
                  configuration: [],
                  files: { pieces: 1, items: [] },
                },
                name: names[product],
                options: { sk: [], en: [] },
                perPhoto: true,
                quantity: 1,
                cents: 2400,
              },
            ],
            reward: { percent: 5, cents: 120, eligible: 2400 },
            checkout: {
              email: "jana@example.invalid",
              recipient: "Jana Vzorová",
              payment: "transfer",
              delivery: "courier",
            },
            destination: "Testovacia 1, 811 01 Bratislava, SK",
            deliveryFee: 0,
            paymentFee: 0,
            total: 2400,
          }),
        ),
      db
        .prepare(
          `INSERT INTO outbox(id,orderId,staff,status,revision,created,sent)
          VALUES(?1,?2,0,'delivered',1,?3,?3)`,
        )
        .bind("mail-" + n, id, month + "-01T00:00:00.000Z"),
      db
        .prepare(
          `INSERT INTO feedback(orderId,response,created,userId,percent,redeemedBy)
          VALUES(?,?,?,'jana',?,?)`,
        )
        .bind(
          id,
          text,
          month + "-01T0" + n + ":00:00.000Z",
          allowed ? 5 : null,
          redeemed ?? null,
        ),
    ]);
    if (allowed)
      await db
        .prepare(
          "INSERT INTO feedbackPublication(orderId,locale,permissionVersion) VALUES(?,'sk','pixea-quote-5-v1')",
        )
        .bind(id)
        .run();
  }
  const praise =
    "Farby sú presne také ako na obrazovke. Balenie bolo pevné. Ďakujem aj pani na telefóne.";
  await respond(1, "prints", "Krásne farby a rýchle dodanie.", false);
  await respond(2, "panel", "Panel prišiel o dva dni neskôr.", false);
  await respond(
    3,
    "panel",
    "Panel je krásny, ale dodanie meškalo.",
    true,
    "order-1",
  );
  await respond(4, "prints", praise, true);

  const buyer = await visit("customer");
  await buyer.goto("/sk/objednavky/hodnotenia?view=overview");
  assert.match(buyer.url(), /\/sk\/auth/);
  assert.equal((await buyer.request.get("/api/staff/feedback")).status(), 404);

  const page = await visit("admin");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const main = page.locator("main");
  const path = "/sk/objednavky/hodnotenia";
  await page.goto(path);
  const card = main.locator("section", { hasText: "Farby sú presne" });
  const late = main.locator("section", { hasText: "dodanie meškalo" });
  await late.getByText("Kritika", { exact: true }).waitFor();
  assert.equal(await main.locator("section.card").count(), 2);
  await card
    .getByRole("textbox", { name: /Úryvok/ })
    .fill("Farby sú presne také ako na obrazovke. Balenie bolo pevné.");
  await card
    .locator("mark")
    .getByText(/Balenie bolo pevné\.$/)
    .waitFor();
  await shot(page, "answers");

  // Marking text chooses the quote as well.
  await card.locator("mark").evaluate((mark) => {
    const range = document.createRange();
    range.setStart(mark.firstChild, 0);
    range.setEnd(mark.firstChild, 38);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
  });
  await card.locator("blockquote").dispatchEvent("pointerup");
  await card.getByText("„Farby sú presne také ako na obrazovke.“").waitFor();
  await card.getByRole("button", { name: "Zverejniť úryvok" }).click();
  await card.waitFor({ state: "detached" });
  await main.getByRole("link", { name: "Na webe", exact: true }).click();
  await main.getByText("Zobrazuje sa").waitFor();
  await shot(page, "website");

  await main.getByRole("link", { name: "Prehľad", exact: true }).click();
  await main.getByText("Panel: dodanie").waitFor();
  await main.getByText("2 / 4").waitFor();
  await shot(page, "overview");
  const csv = await page.request.get("/api/staff/feedback");
  assert.match(await csv.text(), /"2601001202";"sk";"Panel";"";"delivery"/);
  await main.getByRole("link", { name: "Pozrieť odpovede" }).click();
  await main.getByText("Dodanie, Panel: 2").waitFor();
  const first = main.locator("section", { hasText: "o dva dni" });
  await first.getByRole("button", { name: "Skontrolovať témy" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Cena").selectOption("praise");
  await dialog.getByRole("button", { name: "Uložiť" }).click();
  await dialog.waitFor({ state: "detached" });
  await first.getByText(/Dodanie: kritika, Cena: pochvala/).waitFor();
  await first.getByRole("button", { name: "Upraviť témy" }).waitFor();

  await main.getByRole("link", { name: "Odmeny", exact: true }).click();
  await main.getByText("1,20 €", { exact: true }).waitFor();
  await shot(page, "rewards");
  const rate = main.getByLabel(/^Zľava za odpoveď/);
  await rate.fill("21");
  await main.getByRole("button", { name: "Uložiť" }).click();
  await main.getByRole("alert").waitFor();
  await rate.fill("8");
  await main.getByText(/zákazník ušetrí 1,60/).waitFor();
  await main.getByRole("button", { name: "Uložiť" }).click();
  await page.locator(".toast-message", { hasText: "Uložené" }).waitFor();

  // Discounts already given stay the same.
  await page.goto("/sk/nastavenia?section=history");
  await main.getByText("Zľava za hodnotenie:").waitFor();
  await page.goto("/en/orders/feedback?view=rewards");
  await main.getByText("5 % for order").first().waitFor();
});
