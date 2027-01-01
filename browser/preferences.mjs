import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("admins set up hours, limits, margins, payments and email texts", async (t) => {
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

  const buyer = await visit("customer");
  await buyer.goto("/sk/nastavenia?section=margin");
  assert.match(buyer.url(), /\/sk\/auth/);

  const page = await visit("admin");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const main = page.locator("main");
  const save = main.getByRole("button", { name: "Uložiť", exact: true });
  const open = (name) =>
    main
      .getByRole("navigation", { name: "Nastavenia" })
      .getByRole("link", { name })
      .click();
  const title = (name) =>
    main.getByRole("heading", { name, exact: true, level: 2 }).waitFor();
  const saved = async (key) => {
    await page.locator(".toast-message", { hasText: "Uložené" }).waitFor();
    return JSON.parse(
      await db
        .prepare(
          "SELECT value FROM settingVersion WHERE key=? ORDER BY id DESC LIMIT 1",
        )
        .bind(key)
        .first("value"),
    );
  };
  const done = () =>
    page
      .locator(".toast-message", { hasText: "Uložené" })
      .waitFor({ state: "detached" });

  await page.goto("/sk/prehlad");
  await page.getByRole("link", { name: "Nastavenia", exact: true }).click();
  await title("Kontakt");

  await open("Hranice marže");
  await title("Hranice marže");
  assert.ok(await save.isDisabled());
  await shot(page, "margin");
  const low = main.getByRole("spinbutton", { name: "Nízka pod, percent" });
  await low.fill("80");
  await main
    .getByText("Nízka marža musí mať menšie číslo ako dobrá.")
    .waitFor();
  await low.fill("30");
  await main.getByRole("slider", { name: /^Dobrá od/ }).fill("50");
  await save.click();
  assert.deepEqual(await saved("margin"), { good: 50, low: 30 });
  await done();

  await open("Otváracie hodiny");
  await main.getByLabel("Od", { exact: true }).fill("00:00");
  await main.getByLabel("Do", { exact: true }).fill("23:59");
  await main.getByRole("button", { name: "Pridať voľno" }).click();
  await main.getByLabel("Od", { exact: true }).nth(1).fill("2020-12-24");
  await main.getByLabel("Do", { exact: true }).nth(1).fill("2020-12-31");
  await main.getByLabel(/^Prečo/).fill("Vianoce");
  await shot(page, "hours");
  await save.click();
  assert.deepEqual(await saved("hours"), {
    opens: 0,
    closes: 1439,
    closed: [{ from: "2020-12-24", to: "2020-12-31", note: "Vianoce" }],
  });
  await done();

  await open("Časové limity");
  await main.getByLabel(/^Skontrolovať do/).fill("");
  await main.getByLabel(/^Odoslať do/).fill("8");
  await shot(page, "limits");
  await save.click();
  assert.deepEqual(await saved("limits"), {
    new: null,
    processed: 24,
    prepared: 8,
    delivery: null,
  });
  await done();

  // Somebody can always pay, and checkout follows the switch.
  await open("Spôsoby platby");
  const transfer = main.getByRole("switch", { name: /Prevod na účet/ });
  const cash = main.getByRole("switch", { name: /Dobierka/ });
  await transfer.click();
  await cash.click();
  await save.click();
  await main.getByText(/Aspoň jeden funkčný spôsob/).waitFor();
  await transfer.click();
  await shot(page, "payments");
  await save.click();
  assert.deepEqual(await saved("payments"), {
    transfer: true,
    collection: false,
  });
  await done();

  await open("Texty e-mailov");
  await main.getByLabel("Slovensky").nth(1).fill("Už sa to tlačí.");
  await shot(page, "mails");
  await save.click();
  assert.equal((await saved("mails")).processed.sk, "Už sa to tlačí.");

  for (const [name, text] of [
    ["Doručenie", /Osobný odber zdarma/],
    ["Fakturačné údaje", /Obchodné meno/],
    ["Moje upozornenia", /admin@example\.invalid/],
    ["Tím", /\(vy\)/],
    ["Prepojenia", /Fio banka/],
  ]) {
    await open(name);
    await title(name);
    await main.getByText(text).first().waitFor();
    await shot(page, name.slice(0, 3));
  }
  await main.getByRole("link", { name: "História zmien" }).click();
  await main.getByText("dobrá od 50 %, nízka pod 30 %").waitFor();
  await main.getByText(/prevod zapnuté, dobierka vypnuté/).waitFor();
  await shot(page, "history");

  // A phone shows the menu first and a way back to it.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/en/settings");
  await main.getByRole("link", { name: "Margin limits" }).click();
  await main.getByRole("link", { name: "All settings" }).click();
  await main.getByRole("link", { name: "Opening hours" }).waitFor();
  await shot(page, "menu");
});
