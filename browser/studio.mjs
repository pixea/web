import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

test("studio hosts expose a private landing page and embedded gallery ordering", async (t) => {
  const { db, mf, origin, close } = await startShop({ checkout: true });
  t.after(close);
  await db
    .prepare(
      `INSERT INTO product (id,name,slug,size,status,files,pricing,image)
    SELECT 'canvas','{"en":"Canvas","sk":"Fotoplátno"}','{"en":"canvas","sk":"fotoplatno"}',size,status,files,pricing,'/products/canvas.jpg' FROM product WHERE id='sample'`,
    )
    .run();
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
      assert.equal(await page.locator("aside, header nav").count(), 0);
      assert.equal(
        await page.locator("footer a").getAttribute("href"),
        "https://pixea.sk/" + locale,
      );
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
    assert.equal(await page.locator("header img").count(), logoKey ? 1 : 0);
    assert.ok(!(await page.content()).includes(album));
    assert.ok(!(await page.content()).includes(invitation));
    assert.ok(!(await page.content()).includes("Private album"));
    await page
      .getByText(sk ? "Súkromné galérie" : "Private galleries", { exact: true })
      .waitFor();
    assert.equal(await page.locator("main input").count(), 0);
    await page.goto(
      shop + (sk ? "/galeria" : "/gallery") + "#" + album + "." + invitation,
    );
    await page.getByText("Private album", { exact: true }).waitFor();
    const delivery = page.locator("#delivery");
    assert.equal(await delivery.locator(".btn-main").count(), 1);
    assert.ok(await delivery.locator("a[download].btn-main").isVisible());
    const explore = delivery.getByRole("link", {
      name: sk ? "Pozrieť možnosti tlače" : "Explore prints",
    });
    assert.match(await explore.getAttribute("class"), /\bbtn-quiet\b/);
    await explore.click();
    await page.waitForURL("**/" + album + "#prints");
    assert.equal(
      await page.locator("#prints button:not(.btn-main)").count(),
      0,
    );
    assert.equal(
      await delivery.locator("a[download]").innerText(),
      sk ? "Stiahnuť všetko" : "Download all",
    );
    const canvas = page
      .locator("#prints article")
      .filter({ hasText: sk ? "Fotoplátno" : "Canvas" });
    await canvas.getByRole("button").click();
    const frame = page.frameLocator(".gallery-order iframe");
    const review = frame.getByRole("button", {
      name: sk ? "Pokračovať" : "Continue",
      disabled: false,
      exact: true,
    });
    await review.waitFor();
    assert.equal(
      await frame.locator("main #print-request,main select").count(),
      0,
    );
    await frame
      .getByRole("heading", { name: sk ? "Fotoplátno" : "Canvas", exact: true })
      .waitFor();
    await page.locator("main img").first().waitFor();
    assert.equal(
      await frame.locator("header nav, aside img, footer a[href='/']").count(),
      0,
    );
    assert.ok(await frame.locator(".studio-theme").count());
    await capture("editor");
    await review.click();
    await frame.locator("main input[name=phone]").waitFor();
    await capture("checkout");
    await page
      .getByRole("button", { name: sk ? "Späť do galérie" : "Back to gallery" })
      .click();
    await page
      .getByRole("button", { name: sk ? "Späť k objednávke" : "Resume order" })
      .click();
    await frame.locator("main input[name=phone]").waitFor();
    assert.ok(new URL(page.url()).pathname.endsWith(album));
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
    assert.equal(cart.items[0].productId, "canvas");
    assert.ok(!cart.items[0].needsConfirmation);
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
