import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

async function open(t, options) {
  const { origin, close, mail } = await startShop(options);
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(7500);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/sk/kontakt");
  const main = page.locator("main");
  await main.locator("form").waitFor();
  return { page, main, mail, submit: main.locator("button[type=submit]") };
}

async function capture(page, name) {
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (!process.env.CONTACT_SHOTS) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images]
        .filter((img) => img.offsetWidth > 0)
        .map((img) => img.decode()),
    );
  });
  await page.screenshot({
    path: process.env.CONTACT_SHOTS + "/" + name + ".png",
    fullPage: true,
    animations: "disabled",
  });
}

test("a guest can switch languages, correct a message and retry a lost response once", async (t) => {
  const { page, main, mail, submit } = await open(t, {
    loseMailResponse: () => true,
  });
  const phone = "a[href='tel:+421917689801']";
  assert.equal(await main.locator(phone).innerText(), "0917 689 801");
  assert.equal(await page.locator("footer " + phone).count(), 1);
  await capture(page, "sk-phone");
  await main.locator("#message").fill("   ");
  await main.locator("#email").fill("bad");
  await main.locator("#order").fill("wrong");
  await submit.click();
  await main.locator("#email-error").waitFor();
  assert.equal(await main.locator("[aria-invalid=true]").count(), 3);
  assert.equal(await page.evaluate(() => document.activeElement.id), "email");
  assert.equal(mail.length, 0);
  await capture(page, "sk-errors");

  const text = "Can you print two sizes?\n10 × 15 and 13 × 18 cm";
  await main.locator("#email").fill("guest@example.invalid");
  await main.locator("#message").fill(text);
  await main.locator("#order").fill("0123456789");
  await page.getByRole("link", { name: /English/ }).click();
  await page.waitForURL("**/en/contact");
  await page.waitForFunction(
    () => document.querySelector("#order")?.value === "0123456789",
  );
  assert.equal(await main.locator("#message").inputValue(), text);
  assert.equal(await main.locator(phone).innerText(), "+421 917 689 801");
  await page.setViewportSize({ width: 1440, height: 940 });
  await capture(page, "en-desktop");
  await submit.click();
  await main.getByRole("alert").waitFor();
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, "info@pixea.sk");
  assert.equal(mail[0].reply_to, "guest@example.invalid");
  assert.match(mail[0].subject, /0123456789/);
  assert.ok(mail[0].text.replaceAll("\r\n", "\n").includes(text));
  assert.equal(await main.locator("#message").inputValue(), text);
  await capture(page, "en-retry");
  await submit.click();
  await main.getByRole("status").waitFor();
  assert.equal(mail.length, 1);
  assert.equal(await main.locator("form").count(), 0);
  await capture(page, "en-sent");
  await page.getByRole("link", { name: /Slovenčina/ }).click();
  await page.waitForURL("**/sk/kontakt");
  assert.equal(await main.locator("#message").inputValue(), "");
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem("pixea:contact")),
    null,
  );
});

test("customer messages need no order and repeated requests are limited", async (t) => {
  const { page, main, mail, submit } = await open(t, { catalog: false });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ colorScheme: "dark" });
  await capture(page, "sk-dark");
  for (let i = 0; i < 6; i++) {
    if (i) await page.reload();
    await main.locator("#email").fill("guest@example.invalid");
    await main.locator("#message").fill("Ktorý papier odporúčate? " + i);
    await submit.click();
    if (i < 5) await main.getByRole("status").waitFor();
    else await main.getByText("Skúste to znova o minútu.").waitFor();
  }
  assert.equal(mail.length, 5);
  assert.equal(mail[0].subject, "Pixea · Kontakt");
});

test("a branch preview never sends an inquiry to the shop", async (t) => {
  const { main, mail, submit } = await open(t, { preview: true });
  await main.locator("#email").fill("guest@example.invalid");
  await main.locator("#message").fill("Potrebujem poradiť.");
  await submit.click();
  await main.getByRole("alert").waitFor();
  assert.match(await main.getByRole("alert").innerText(), /ukážke/);
  assert.equal(mail.length, 0);
});
