import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { releases } from "../src/changelog.ts";
import { startShop } from "./local.mjs";
import { assignRole } from "./role-fixture.mjs";

test("staff and professionals work outside the shop's navigation", async (t) => {
  const shop = await startShop();
  t.after(() => shop.close());
  const { db, origin } = shop;
  const expires = Date.now() + 1e7;
  for (const [id, role] of [
    ["admin", "admin"],
    ["pro", "photographer"],
    ["buyer", "customer"],
  ]) {
    await db.batch([
      db
        .prepare(
          "INSERT INTO user(id,name,email,emailVerified) VALUES(?,?,?,1)",
        )
        .bind(id, id, id + "@example.invalid"),
      db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
        )
        .bind(id, id, expires),
    ]);
    await assignRole(db, id, role);
  }
  const browser = await chromium.launch();
  t.after(() => browser.close());
  async function visit(user, width) {
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width, height: 800 },
    });
    context.setDefaultTimeout(10_000);
    await context.addCookies([
      { name: "authjs.session-token", value: user, url: origin },
    ]);
    return context.newPage();
  }
  const fits = async (page) =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );

  for (const [user, entry, area, start, other] of [
    ["admin", "Administrácia", "Administrácia", "/sk/prehlad", "Produkty"],
    ["pro", "Štúdio", "Štúdio", "/sk/galeria/sprava", "Moje objednávky"],
  ]) {
    const page = await visit(user, 1280);
    await page.goto("/sk");
    await page.getByRole("link", { name: entry, exact: true }).click();
    await page.waitForURL(origin + start);
    const panel = page.getByRole("navigation", { name: area });
    await panel.waitFor();
    assert.equal(await page.locator("footer").count(), 0);
    await panel.getByRole("link", { name: other }).click();
    await panel.locator("[aria-current=page]", { hasText: other }).waitFor();
    await page.getByRole("link", { name: "Späť na pixea.sk" }).click();
    await page.waitForURL(origin + "/sk");
    await page.locator("footer").waitFor();
    assert.equal(await panel.count(), 0);

    const phone = await visit(user, 320);
    await phone.goto("/sk");
    await fits(phone);
    await phone.goto(start);
    await fits(phone);
    await phone.getByRole("navigation", { name: "Rýchla navigácia" }).waitFor();
    await phone.getByRole("button", { name: "Menu", exact: true }).click();
    const menu = phone.getByRole("dialog");
    await menu.getByRole("link", { name: "Môj účet" }).click();
    await menu.waitFor({ state: "detached" });
    await phone.waitForURL(/tab=account/);
    await phone.getByRole("button", { name: "Menu", exact: true }).click();
    await menu.getByRole("link", { name: "Späť na pixea.sk" }).click();
    await phone.waitForURL(origin + "/sk");
  }

  const changes = releases.flatMap((release) => release.changes);
  for (const [user, sections] of [
    ["admin", new Set(changes.map(({ area }) => area)).size],
    ["pro", 2],
  ]) {
    const page = await visit(user, 320);
    await page.goto(user === "admin" ? "/sk/prehlad" : "/sk/galeria/sprava");
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("link", { name: /^Verzia \d/ })
      .click();
    await page.waitForURL(origin + "/sk/co-je-nove");
    await page.getByRole("heading", { level: 1, name: "Čo je nové" }).waitFor();
    await fits(page);
    const nav = page.getByRole("navigation", { name: "Časti aplikácie" });
    assert.equal(await nav.getByRole("link").count(), sections + 1);
    await nav.getByRole("link", { name: /^Galérie/ }).click();
    await page.waitForURL(/area=galleries/);
    await nav.locator("[aria-current=true]", { hasText: "Galérie" }).waitFor();
  }

  // The version stays in view when the menu is taller than the screen.
  const short = await visit("admin", 1280);
  await short.setViewportSize({ width: 1280, height: 600 });
  await short.goto("/sk/prehlad");
  const bottom = await short
    .getByRole("link", { name: /^Verzia \d/ })
    .evaluate((link) => link.getBoundingClientRect().bottom);
  assert.ok(bottom <= 600);

  const buyer = await visit("buyer", 1280);
  const refused = await buyer.goto("/sk/co-je-nove");
  assert.equal(refused.status(), 404);
  assert.equal(await buyer.getByText("Zlepšené").count(), 0);
  await buyer.goto("/sk/auth?tab=account");
  await buyer.locator("footer").waitFor();
  assert.equal(await buyer.locator("[data-workspace]").count(), 0);
  assert.equal(
    await buyer.getByRole("link", { name: /Administrácia|Štúdio/ }).count(),
    0,
  );
});
