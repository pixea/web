import { assignRole } from "./role-fixture.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import axe from "axe-core";
import { startShop } from "./local.mjs";

test("an admin changes the shop's details in one place", async (t) => {
  const shop = await startShop({ checkout: true, drafts: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(async () => {
    await browser.close();
    await shop.close();
  });
  const { db, origin } = shop;
  async function signIn(id, role, photographer) {
    await db
      .prepare("INSERT INTO user(id,email,emailVerified,name) VALUES(?,?,1,?)")
      .bind(id, id + "@example.invalid", "Eva " + id)
      .run();
    await assignRole(db, id, role);
    if (photographer) await assignRole(db, id, "photographer");
    const token = crypto.randomUUID();
    await db
      .prepare("INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)")
      .bind(token, id, Date.now() + 864e5)
      .run();
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    await context.addCookies([
      { name: "authjs.session-token", value: token, url: origin },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    return page;
  }
  const scan = async (page) => {
    // Colours fade between states, so measure them once they have settled.
    await page.waitForFunction(() =>
      document
        .getAnimations()
        .every(
          (animation) =>
            animation.playState !== "running" ||
            animation.effect?.getTiming().iterations === Infinity,
        ),
    );
    await page.evaluate(axe.source);
    const { violations } = await page.evaluate(() =>
      window.axe.run(document, {
        rules: { "color-contrast-enhanced": { enabled: true } },
      }),
    );
    assert.deepEqual(
      violations.map((v) => [v.id, v.nodes[0].html.slice(0, 160)]),
      [],
    );
    assert.ok(
      (await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      )) <= 0,
    );
  };

  const customer = await signIn("customer1", "customer");
  await customer.goto("/sk/udaje-obchodu");
  assert.match(customer.url(), /\/sk\/auth/);

  const admin = await signIn("boss", "admin", true);
  await admin.goto("/sk/auth?tab=account");
  for (const role of ["Admin", "Fotograf"])
    await admin.locator("h1").getByText(role, { exact: true }).waitFor();

  const stale = await admin.context().newPage();
  await stale.goto("/en/settings?section=contact");
  await admin.goto("/sk/udaje-obchodu");
  await admin.waitForURL(origin + "/sk/nastavenia");
  const main = admin.locator("main");
  const review = main.getByRole("button", { name: "Skontrolovať zmeny" });
  const dialog = admin.getByRole("alertdialog");
  await scan(admin);
  await review.click();
  await main.getByText("Zatiaľ ste nič nezmenili.").waitFor();

  await main.getByLabel("Telefón").fill("12");
  await review.click();
  await main.getByText("Skontrolujte označené pole.").waitFor();
  assert.equal(await dialog.count(), 0);

  await main.getByLabel("Telefón").fill("0903/123 456");
  await main.getByLabel("E-mail").fill("ahoj@example.com");
  await main.getByLabel("Ulica a číslo", { exact: true }).fill("Hlavná 1");
  await review.click();
  await dialog.getByText("Po zmene: +421 903 123 456").waitFor();
  assert.equal(await dialog.locator("dt").count(), 3);
  await scan(admin);
  const save = dialog.getByRole("button", { name: "Zmeniť údaje" });
  assert.ok(await save.isDisabled());
  assert.equal(
    await db.prepare("SELECT count(*) n FROM shopDetails").first("n"),
    0,
  );
  await dialog.getByRole("textbox").fill("Pixea");
  await save.click();
  await dialog.waitFor({ state: "detached" });

  // The company has a section of its own and keeps the new contact.
  await main.getByRole("link", { name: "Fakturačné údaje" }).click();
  await main.getByLabel("Obchodné meno").fill("Nová Pixea, s.r.o.");
  await review.click();
  await dialog.getByText("Po zmene: Nová Pixea, s.r.o.").waitFor();
  assert.equal(await dialog.locator("dt").count(), 1);
  await dialog.getByRole("textbox").fill("Pixea");
  await save.click();
  await dialog.waitFor({ state: "detached" });
  await main.getByRole("link", { name: "História zmien" }).click();
  await main.getByText("Eva boss").first().waitFor();
  await scan(admin);
  for (const width of [320, 360, 375, 390]) {
    await admin.setViewportSize({ width, height: 780 });
    await scan(admin);
  }

  const visitor = await browser.newPage({ baseURL: origin });
  for (const [path, parts] of [
    ["/sk", ["ahoj@example.com", "0903 123 456", "Hlavná 1", "Nová Pixea"]],
    ["/en/contact", ["ahoj@example.com", "+421 903 123 456", "Hlavná 1"]],
    ["/sk/obchodne-podmienky", ["Nová Pixea, s.r.o.", "ahoj@example.com"]],
    ["/en/privacy", ["Nová Pixea, s.r.o.", "+421 903 123 456"]],
  ]) {
    await visitor.goto(path);
    const text = await visitor.locator("body").innerText();
    for (const part of parts) assert.ok(text.includes(part), path + " " + part);
    assert.doesNotMatch(text, /info@pixea\.sk|689 801|D\.MEDIA/, path);
  }

  // A page opened before the change can't overwrite it.
  await stale.getByLabel("Phone").fill("+421 911 111 111");
  await stale.getByRole("button", { name: "Review changes" }).click();
  const late = stale.getByRole("alertdialog");
  await late.getByRole("textbox").fill("pixea");
  await late.getByRole("button", { name: "Change details" }).click();
  await late.getByText(/Reload the page/).waitFor();
  assert.equal(
    await db.prepare("SELECT count(*) n FROM shopDetails").first("n"),
    2,
  );
});
