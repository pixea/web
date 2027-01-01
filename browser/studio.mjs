import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

test("the public shop carries only the current studio identity through ordering", async (t) => {
  const { db, mf, origin, close } = await startShop({ checkout: true });
  t.after(close);
  const bucket = await mf.getR2Bucket("PHOTOS");
  const { AUTH_SECRET } = await mf.getBindings();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin ||
      (url.hostname.endsWith(".localhost") && url.port === new URL(origin).port)
      ? route.continue()
      : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(18000);
  const logo = await page.evaluate(() => {
    const image = document.createElement("canvas");
    image.width = 140;
    image.height = 90;
    const c = image.getContext("2d");
    c.fillStyle = "#ad3a19";
    c.beginPath();
    c.arc(88, 25, 18, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#14494b";
    c.beginPath();
    c.moveTo(6, 80);
    c.lineTo(55, 16);
    c.lineTo(86, 55);
    c.lineTo(108, 29);
    c.lineTo(138, 80);
    c.fill();
    return image.toDataURL().split(",")[1];
  });
  await bucket.put("studio/sun", Buffer.from(logo, "base64"));
  const photo = readFileSync("public/family.jpg");
  for (const [slug, name, locale, width, logoKey] of [
    ["sun-ridge", "Sun Ridge", "en", 1280, "studio/sun"],
    ["vysiny", "Výšiny", "sk", 390, null],
  ]) {
    const sk = locale === "sk";
    const base = origin.replace("localhost", slug + ".localhost");
    const shop = base + "/" + locale;
    const id = crypto.randomUUID();
    const album = crypto.randomUUID();
    const file = crypto.randomUUID();
    const secret = crypto.randomUUID();
    const host = new URL(base).host;
    await db
      .prepare(
        "INSERT INTO user(id,emailVerified,roles) VALUES (?,1,json_array('customer','photographer'))",
      )
      .bind(id)
      .run();
    await db
      .prepare(
        "INSERT INTO photographer(userId,name,slug,logo,accent) VALUES (?,?,?,?,'#ad3a19')",
      )
      .bind(id, name, slug, logoKey)
      .run();
    await db
      .prepare(
        "INSERT INTO gallery(id,title,host,photographerId,share) VALUES (?,'Private album',?,?,?)",
      )
      .bind(album, host, id, secret)
      .run();
    await db
      .prepare(
        "INSERT INTO galleryPhoto (id,galleryId,name,size,ready) VALUES (?,?,'Private.jpg',?,1)",
      )
      .bind(file, album, photo.length)
      .run();
    for (const prefix of ["original", "thumbnail"])
      await bucket.put(prefix + "/gallery/" + album + "/" + file, photo, {
        customMetadata: { width: "640", height: "427" },
      });
    const invitation = createHmac("sha256", AUTH_SECRET)
      .update(album + "." + host + "." + secret)
      .digest("base64url");
    async function capture(label) {
      await page.getByText(name, { exact: true }).first().waitFor();
      await page
        .getByText(
          sk
            ? "Tlač a doručenie zabezpečuje Pixea"
            : "Printed and delivered by Pixea",
        )
        .waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      // A logo for the other theme is hidden, so it never loads. decode()
      // rejects when the browser swaps to another size, so check the result.
      await page.waitForFunction(() =>
        [...document.querySelectorAll("main img,aside img")]
          .filter((image) => image.offsetWidth)
          .every((image) => {
            image.loading = "eager";
            return image.complete && image.naturalWidth > 0;
          }),
      );
      await page.evaluate(() => window.scrollTo(0, 0));
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.GALLERY_SHOTS) {
        const height = await page.evaluate(
          () => document.documentElement.scrollHeight,
        );
        await page.setViewportSize({ width, height });
        await page.screenshot({
          path:
            process.env.GALLERY_SHOTS +
            "/studio-" +
            label +
            "-" +
            width +
            ".png",
          fullPage: true,
          animations: "disabled",
        });
        await page.setViewportSize({ width, height: 900 });
      }
    }
    await page.setViewportSize({ width, height: 900 });
    await page.goto(shop);
    await capture("home");
    assert.equal(await page.locator("aside img").count(), logoKey ? 1 : 0);
    assert.ok(!(await page.content()).includes(album));
    assert.ok(!(await page.content()).includes(invitation));
    assert.ok(!(await page.content()).includes("Private album"));
    const order = shop + (sk ? "/objednavka" : "/order");
    await page
      .locator('main a[href="' + new URL(order).pathname + '"]')
      .first()
      .click();
    await page.waitForURL(order);
    await page.locator("main input[type=file]").waitFor({ state: "attached" });
    await capture("upload");
    await page.goto(
      shop + (sk ? "/galeria" : "/gallery") + "#" + album + "." + invitation,
    );
    await page.getByText("Private album", { exact: true }).waitFor();
    await page.getByText(sk ? /Objednať tlač/ : /Order prints/).click();
    await page
      .getByRole("button", {
        name: sk ? "Upraviť" : "Open editor",
        exact: true,
      })
      .click();
    const review = page.getByRole("button", {
      name: sk ? "Pokračovať" : "Continue",
      disabled: false,
      exact: true,
    });
    await review.waitFor();
    await page.locator("main img").first().waitFor();
    await capture("editor");
    await review.click();
    await page.locator("main input[name=phone]").waitFor();
    await capture("checkout");
    const cookie = (await context.cookies(base)).find(
      (c) => c.name === "cartId",
    );
    const cart = JSON.parse(
      await db
        .prepare('SELECT content FROM "guest-cart" WHERE id=?')
        .bind(cookie.value)
        .first("content"),
    );
    assert.equal(cart.items.length, 1);
    const attached = cart.items[0].files.items[0];
    assert.equal(attached.s3Key, "gallery/" + album + "/" + file);
    assert.equal(attached.metadata.studio, name);
    assert.ok(!JSON.stringify(cart).includes(invitation));
    await db
      .prepare("UPDATE user SET roles=json_array('customer') WHERE id=?")
      .bind(id)
      .run();
    await page.goto(shop);
    assert.equal(await page.getByText(name, { exact: true }).count(), 0);
    assert.equal(
      await page.evaluate(async () => (await fetch("/api/studio/logo")).status),
      404,
    );
  }
  for (const url of [
    origin,
    origin.replace("localhost", "unknown.localhost"),
  ]) {
    await page.goto(url + "/en");
    assert.equal(await page.locator("aside").count(), 0);
    assert.equal(
      await page.evaluate(async () => (await fetch("/api/studio/logo")).status),
      404,
    );
  }
});
