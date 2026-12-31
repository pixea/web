import { defaults } from "../src/lib/shop-details.ts";
import { readFileSync } from "node:fs";
import { selection } from "../retention/cart-summary.mjs";
import { returnToken } from "../retention/resume.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { reminder } from "../retention/reminder.mjs";
import { notify, unsubscribe } from "../retention/notifications.mjs";
import { startShop } from "./local.mjs";

async function capture(page, name) {
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  if (process.env.REMINDER_SHOTS)
    await page.locator("body").screenshot({
      path: process.env.REMINDER_SHOTS + "/" + name + ".png",
    });
}

test("cart email fits small screens, confirms opt-out and returns verified customers to their own cart", async (t) => {
  const { db, close, origin, mf, mail } = await startShop({ checkout: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const { AUTH_SECRET } = await mf.getBindings();
  const env = { AUTH_SECRET, DB: db };
  const photos = await mf.getR2Bucket("PHOTOS");
  const samples = [
    "family",
    "design/butterfly",
    "products/custom",
    "products/panel",
  ].map((name) => readFileSync("public/" + name + ".jpg"));
  let index = 0;
  const day = 86400000;
  const config = [
    {
      id: "finish",
      type: "radio-card",
      name: { sk: "Papier", en: "Finish" },
      options: [
        { id: "m", name: { sk: "Matný papier", en: "Matte paper" } },
        { id: "g", name: { sk: "Lesklý papier", en: "Glossy paper" } },
      ].map((option) => ({
        ...option,
        price: { type: "fixed", cost: 0, margin: 0 },
      })),
    },
  ];
  await db
    .prepare(
      "UPDATE product SET name=?,size=?,configuration=? WHERE id='sample'",
    )
    .bind(
      JSON.stringify({ sk: "Fotografie", en: "Photo prints" }),
      JSON.stringify({
        options: [{ dimensions: [100, 150] }, { dimensions: [150, 210] }],
      }),
      JSON.stringify(config),
    )
    .run();
  const line = async (count, dimensions, finish, extra = 0) => {
    const files = [];
    for (let i = 0; i < count; i++) {
      const file = samples[index++ % samples.length];
      const s3Key = "a".repeat(64) + "/" + crypto.randomUUID();
      await photos.put("original/" + s3Key, file, {
        httpMetadata: { contentType: "image/jpeg" },
      });
      await photos.put("thumbnail/" + s3Key, file, {
        httpMetadata: { contentType: "image/jpeg" },
      });
      files.push({
        id: crypto.randomUUID(),
        name: "IMG_" + (1420 + index) + ".jpg",
        s3Key,
        size: file.length,
        hasThumbnail: true,
        pieces: i < extra ? 2 : 1,
      });
    }
    return {
      id: crypto.randomUUID(),
      productId: "sample",
      size: { dimensions },
      configuration: [{ id: "finish", value: finish }],
      files: { pieces: 1, items: files },
    };
  };
  const items = [
    await line(16, [100, 150], "m", 4),
    await line(2, [150, 210], "g"),
  ];
  for (const locale of ["sk", "en"]) {
    const id = crypto.randomUUID();
    const email = locale + "@example.invalid";
    const sk = locale === "sk";
    const base = "/" + locale + "/auth";
    const cart = sk ? "/sk/objednavka" : "/en/order";
    await db
      .prepare(
        "INSERT INTO user(id,email,emailVerified,reminderLocale) VALUES(?,?,1,?)",
      )
      .bind(id, email, locale)
      .run();
    const preference = () =>
      db
        .prepare("SELECT reminderLocale FROM user WHERE id=?")
        .bind(id)
        .first("reminderLocale");
    const now = Date.now();
    const bag = {
      id: crypto.randomUUID(),
      locale,
      saved: new Date(now - (sk ? 1 : 7) * day).toISOString(),
      items,
    };
    const save = async (content) =>
      db
        .prepare("UPDATE user SET cart=? WHERE id=?")
        .bind(JSON.stringify(content), id)
        .run();
    await save(bag);
    const message = (content) =>
      selection(db, content, locale).then((summary) =>
        reminder(
          defaults,
          origin,
          locale,
          AUTH_SECRET,
          id,
          email,
          content,
          now,
          summary,
        ),
      );
    const deliver = async (content) => {
      await save(content);
      const sent = [];
      await notify(
        { ...env, PHOTOS: photos },
        now,
        (_key, to, _title, text, _headers, html) =>
          sent.push({
            to,
            text,
            html: html.replaceAll("https://pixea.sk", origin),
          }),
      );
      assert.equal(sent.length, 1);
      assert.equal(sent[0].to, email);
      return sent[0];
    };
    const plain = await deliver({
      ...bag,
      id: crypto.randomUUID(),
      items: [{ ...items[0], galleryDiscountCents: 100 }, items[1]],
    });
    assert.doesNotMatch(plain.html, /5%|5 %|zľavu|off your prints/);
    const { html, text } = await deliver(bag);
    for (const body of [html, text]) {
      assert.match(body, sk ? /5 % na tlač/ : /5% off your prints/);
      assert.match(body, sk ? /2,20/ : /2\.20/);
      assert.match(body, sk ? /Platí do/ : /until/);
    }
    for (const body of [html, text]) {
      assert.doesNotMatch(body, /IMG_|example\.invalid|Sign in|overiť/);
      assert.ok(
        body.includes("18") &&
          body.includes("10 × 15 cm") &&
          body.includes("15 × 21 cm"),
      );
    }
    const uploaded = await message({
      ...bag,
      items: [{ ...items[0], needsConfirmation: true }],
    });
    assert.ok(!uploaded.text.includes("10 × 15"));

    const page = await browser.newPage({ baseURL: origin });
    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname !== "/api/unsubscribe-bag") return route.continue();
      const response = await unsubscribe(
        new Request(url, { method: req.method(), body: req.postData() }),
        env,
      );
      return route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    });
    page.setDefaultTimeout(18000);
    await page.setContent(uploaded.html);
    await page.setViewportSize({ width: 320, height: 650 });
    await capture(page, locale + "-unfinished");
    for (const [kind, body] of [
      ["", plain.html],
      ["-offer", html],
    ]) {
      await page.setContent(body);
      for (const [width, colorScheme] of [
        [320, "light"],
        [375, "dark"],
        [812, "light"],
        [812, "dark"],
      ]) {
        await page.setViewportSize({ width, height: 520 });
        await page.emulateMedia({ colorScheme });
        await capture(page, [locale + kind, width, colorScheme].join("-"));
      }
    }
    await page.setViewportSize({ width: 320, height: 650 });
    await page.emulateMedia({ colorScheme: sk ? "light" : "dark" });
    const resume = await page.locator("a.primary").getAttribute("href");
    const stop = page.getByRole("link", {
      name: sk ? "Vypnúť pripomienky" : "Stop reminders",
    });
    const optOut = await stop.getAttribute("href");
    await stop.click();
    await page.getByRole("button").waitFor();
    assert.equal(await preference(), locale);
    await capture(page, locale + "-confirm");
    await page.getByRole("button").click();
    await page.getByRole("link").waitFor();
    assert.equal(await preference(), null);
    await capture(page, locale + "-success");
    const broken = new URL(optOut);
    broken.searchParams.set("code", "broken");
    assert.equal((await page.goto(broken.href)).status(), 400);
    assert.equal(
      await page.locator("a").getAttribute("href"),
      "mailto:info@pixea.sk",
    );
    await capture(page, locale + "-broken");

    const auth = base + "?" + new URLSearchParams({ redirect: cart });
    await page.goto(auth);
    await page.locator("main input[type=email]").waitFor();
    assert.equal(await page.locator("input[name=lastPath]").inputValue(), cart);
    const address = new URL(resume);
    assert.equal(address.search, "");
    const api = "/api/cart-return";
    const submit = async (
      context,
      key = address.hash.slice(1),
      confirmed = false,
      source = origin,
    ) => {
      const result = await context.request.post(api, {
        headers: { origin: source },
        data: { token: key, confirmed },
      });
      assert.match(result.headers()["cache-control"], /no-store/);
      return result.status();
    };
    const scanner = await browser.newContext({ baseURL: origin });
    assert.equal((await scanner.request.get(resume)).status(), 200);
    assert.equal((await scanner.request.get(api)).status(), 405);
    assert.equal(await submit(scanner, "invalid"), 410);
    assert.equal(await submit(scanner, address.hash.slice(1) + "extra"), 410);
    await db
      .prepare("UPDATE user SET emailVerified=NULL WHERE id=?")
      .bind(id)
      .run();
    assert.equal(await submit(scanner), 410);
    await db
      .prepare("UPDATE user SET emailVerified=1,email=? WHERE id=?")
      .bind("updated-" + email, id)
      .run();
    assert.equal(await submit(scanner), 410);
    await db
      .prepare("UPDATE user SET email=? WHERE id=?")
      .bind(email, id)
      .run();
    assert.equal(
      await submit(scanner, undefined, false, "https://other.invalid"),
      403,
    );
    const issue = (when) => returnToken(AUTH_SECRET, id, email, bag, when);
    assert.equal(await submit(scanner, await issue(now - 49 * 3600000)), 410);
    await save({ ...bag, saved: new Date().toISOString() });
    assert.equal(await submit(scanner), 410);
    await save({ ...bag, items: [] });
    assert.equal(await submit(scanner), 410);
    await save(bag);
    const key = "original/" + items[0].files.items[0].s3Key;
    await photos.delete(key);
    assert.equal(await submit(scanner), 422);
    await photos.put(key, samples[0]);
    const visitor = await browser.newPage({
      baseURL: origin,
      viewport: { width: sk ? 390 : 1100, height: 840 },
    });
    visitor.setDefaultTimeout(18000);
    await visitor.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await visitor.setContent(html);
    await visitor.locator("a.primary").click();
    await visitor.waitForURL(origin + cart + "?bag=resume");
    await visitor.locator("main input[name=email]").waitFor();
    assert.equal(
      await visitor.locator("main input[name=email]").inputValue(),
      "",
    );
    assert.ok(!(await visitor.locator("body").innerText()).includes(email));
    assert.deepEqual(
      await (await visitor.request.get("/api/auth/session")).json(),
      null,
    );
    assert.equal(await submit(scanner), 410);
    assert.equal(await submit(visitor.context()), 204);
    const photo = "/api/s3/thumbnail/" + items[0].files.items[0].s3Key;
    assert.equal((await visitor.request.get(photo)).status(), 200);
    assert.equal((await scanner.request.get(photo)).status(), 404);
    const rivals = await Promise.all(
      [0, 1].map(async () => {
        const client = await browser.newContext({ baseURL: origin });
        await client.request.get(address.pathname);
        return client;
      }),
    );
    const race = await issue(Date.now());
    const results = await Promise.all(
      rivals.map((client) => submit(client, race)),
    );
    assert.deepEqual(results.sort(), [204, 410]);
    for (const client of rivals) await client.close();
    assert.equal(mail.length, 0);
    await visitor
      .getByText(sk ? "Zľava 5 % na tlač" : "5% off prints", { exact: false })
      .first()
      .waitFor();
    await visitor.reload();
    await visitor.locator("main input[name=email]").waitFor();
    // Both products are back; their photos stay out of the delivery step.
    const edits = visitor
      .locator("main")
      .getByRole("link", { name: sk ? "Upraviť položku" : "Edit item" });
    await edits.nth(items.length - 1).waitFor();
    assert.equal(await visitor.locator("main .photo:visible").count(), 0);
    if (process.env.REMINDER_SHOTS)
      await visitor.screenshot({
        path: process.env.REMINDER_SHOTS + "/" + locale + "-return.png",
        animations: "disabled",
      });
    const conflict = await browser.newPage({
      baseURL: origin,
      viewport: { width: 390, height: 840 },
    });
    conflict.setDefaultTimeout(18000);
    await conflict.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    const expired =
      address.origin +
      address.pathname +
      "#" +
      (await issue(now - 49 * 3600000));
    await conflict.goto(expired);
    await conflict.locator("main [role=alert]").first().waitFor();
    assert.equal(new URL(conflict.url()).hash, "");
    if (process.env.REMINDER_SHOTS)
      await conflict.screenshot({
        path: process.env.REMINDER_SHOTS + "/" + locale + "-expired.png",
      });
    const guest = (await conflict.context().cookies()).find(
      (c) => c.name === "cartId",
    ).value;
    const before = JSON.stringify({
      ...bag,
      id: crypto.randomUUID(),
      items: [{ ...items[1], files: { pieces: 2, items: [] } }],
    });
    await db
      .prepare('INSERT INTO "guest-cart"(id,content) VALUES (?,?)')
      .bind(guest, before)
      .run();
    const local = () =>
      db
        .prepare('SELECT content FROM "guest-cart" WHERE id=?')
        .bind(guest)
        .first("content");
    await conflict.goto(
      address.origin + address.pathname + "#" + (await issue(now)),
    );
    const choice = conflict.getByRole("button", {
      name: sk ? "Otvoriť uloženú objednávku" : "Open saved order",
    });
    await choice.waitFor();
    if (process.env.REMINDER_SHOTS)
      await conflict.screenshot({
        path: process.env.REMINDER_SHOTS + "/" + locale + "-other-cart.png",
      });
    await choice.click();
    await conflict.waitForURL(origin + cart + "?bag=resume");
    await conflict
      .getByRole("button", {
        name: sk ? "Späť k pôvodnému košíku" : "Back to previous cart",
      })
      .click();
    await conflict.waitForFunction(
      () => !document.querySelector("main input[name=email]"),
    );
    assert.equal(await local(), before);
    await conflict.close();

    const wrong = crypto.randomUUID();
    await db
      .prepare("INSERT INTO user(id,email,emailVerified) VALUES(?,?,1)")
      .bind(wrong, "other-" + email)
      .run();
    await db
      .prepare(
        "INSERT INTO session(sessionToken,userId,expires) VALUES (?,?,?)",
      )
      .bind(wrong, wrong, Date.now() + 300000)
      .run();
    await scanner.addCookies([
      { name: "authjs.session-token", value: wrong, url: origin },
    ]);
    const fresh = await issue(Date.now());
    assert.equal(await submit(scanner, fresh), 403);
    assert.ok(!(await scanner.cookies()).some((c) => c.name === "pixea-cart"));
    await scanner.close();
    const token = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO session(sessionToken,userId,expires) VALUES (?,?,?)",
      )
      .bind(token, id, Date.now() + 300000)
      .run();
    await page
      .context()
      .addCookies([
        { name: "authjs.session-token", value: token, url: origin },
      ]);
    await page.goto(auth);
    await page.waitForURL(origin + cart);
    await page.goto(address.origin + address.pathname + "#" + fresh);
    await page.waitForURL(origin + cart + "?bag=resume");
    assert.equal(
      (await page.context().cookies()).some((c) => c.name === "pixea-cart"),
      false,
    );
    for (const target of [
      "/" + locale + "/contact",
      sk ? "/en/order" : "/sk/objednavka",
      "//example.invalid",
    ]) {
      await page.goto(base + "?" + new URLSearchParams({ redirect: target }));
      await page
        .locator("main")
        .getByText(email, { exact: true })
        .first()
        .waitFor();
      assert.equal(new URL(page.url()).pathname, base);
    }
    await page.goto(auth + "&order=" + crypto.randomUUID() + "&conversation=1");
    await page.locator("main [role=alert]").first().waitFor();
    assert.equal(new URL(page.url()).pathname, base);
    await page.close();
    if (sk) {
      const main = visitor.locator("main");
      await main.getByRole("link", { name: "Upraviť položku" }).last().click();
      await main.getByRole("button", { name: "Upraviť fotky" }).last().click();
      await main.getByRole("textbox", { name: /IMG_/ }).first().fill("2");
      await main.getByText("3 výtlačky", { exact: true }).waitFor();
      await main.getByRole("button", { name: "Hotovo" }).click();
      await main
        .getByRole("button", {
          name: "Pokračovať",
          exact: true,
          disabled: false,
        })
        .click();
      await main.getByText(/−2,30/).first().waitFor();
      const updated = JSON.parse(
        await db
          .prepare("SELECT cart FROM user WHERE id=?")
          .bind(id)
          .first("cart"),
      );
      assert.equal(updated.id, bag.id);
      assert.equal(updated.items[1].files.items[0].pieces, 2);
      assert.notEqual(updated.saved, bag.saved);
      assert.equal(await submit(visitor.context()), 410);
    } else {
      const main = visitor.locator("main");
      const field = (name) => main.locator("input[name=" + name + "]");
      await field("email").fill("wrong@example.invalid");
      await field("phone").fill("+421 900 000 000");
      await main.locator("input[value=courier]").check();
      await field("street").fill("Testovacia 1");
      const place = async () => {
        await main.getByRole("button", { name: "Review order" }).click();
        await field("terms").check();
        await main
          .getByText(/5% off prints/)
          .first()
          .waitFor();
        if (
          process.env.REMINDER_SHOTS &&
          (await main.getByText(email, { exact: true }).count())
        ) {
          await visitor.evaluate(() =>
            window.scrollTo({ top: 0, behavior: "instant" }),
          );
          await visitor.screenshot({
            path: process.env.REMINDER_SHOTS + "/en-review.png",
            fullPage: true,
          });
        }
        await main
          .getByRole("button", { name: "Order with obligation to pay" })
          .click();
      };
      await place();
      await field("email").waitFor();
      assert.equal(await field("email").getAttribute("aria-invalid"), "true");
      await main.locator("input[name=email]:focus").waitFor({ timeout: 3000 });
      assert.equal(
        await db.prepare('SELECT count(*) n FROM "order"').first("n"),
        0,
      );
      await field("email").fill(email);
      await place();
      await visitor.waitForURL("**/en/receipt/*");
      await main
        .getByText(/5% off prints/)
        .first()
        .waitFor();
      const accepted = JSON.parse(
        await db.prepare('SELECT snapshot FROM "order"').first("snapshot"),
      );
      assert.deepEqual(accepted.reward, {
        source: "reminder",
        reason: "saved-cart",
        percent: 5,
        cents: 220,
        eligible: 4400,
        expiresAt: now + 2 * day,
      });
      assert.equal(
        accepted.total,
        4180 + accepted.deliveryFee + accepted.paymentFee,
      );
      assert.equal(accepted.deliveryFee, 350);
      assert.equal(
        await db
          .prepare("SELECT count(*) n FROM retentionLog WHERE state='redeemed'")
          .first("n"),
        1,
      );
      if (process.env.REMINDER_SHOTS)
        await visitor
          .locator("main")
          .screenshot({ path: process.env.REMINDER_SHOTS + "/en-receipt.png" });
      assert.deepEqual(
        await db.prepare('SELECT email,userId FROM "order"').first(),
        { email, userId: null },
      );
      assert.equal(
        await db
          .prepare("SELECT cart FROM user WHERE id=?")
          .bind(id)
          .first("cart"),
        null,
      );
      assert.equal(
        (await visitor.context().cookies()).some(
          (c) => c.name === "pixea-cart",
        ),
        false,
      );
      assert.equal(
        await (await visitor.request.get("/api/auth/session")).json(),
        null,
      );
    }
    const single = {
      ...bag,
      id: crypto.randomUUID(),
      items: [{ ...items[1], needsConfirmation: sk }],
    };
    await save(single);
    assert.equal(await submit(visitor.context()), 410);
    await visitor.close();
    const singlePage = await browser.newPage({ baseURL: origin });
    singlePage.setDefaultTimeout(18000);
    await singlePage.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await singlePage.setContent((await message(single)).html);
    await singlePage.locator("a.primary").click();
    await singlePage.waitForURL(origin + cart + "?bag=resume");
    if (sk) {
      await singlePage
        .locator('main input[type="file"]')
        .first()
        .waitFor({ state: "attached" });
      assert.equal(
        await singlePage.locator("main input[name=email]").count(),
        0,
      );
    } else await singlePage.locator("main input[name=email]").waitFor();
    await singlePage.close();
  }
});
