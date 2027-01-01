import { leaveFiles } from "./files.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { encode } from "next-auth/jwt";
import { cameraJpeg, checkRecord } from "../tests/photo-metadata.mjs";
import { startShop } from "./local.mjs";

// Photos and their copies wait behind one button.
const showPhotos = (page) =>
  page
    .getByRole("button", { name: /^(Edit photos|Upraviť fotky)$/ })
    .last()
    .click();
const hidePhotos = (page) =>
  page.getByRole("button", { name: /^(Done|Hotovo)$/ }).click();

async function customer(db) {
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified,roles) VALUES('customer','test@example.invalid',?,json_array('customer'))",
    )
    .bind(Date.now())
    .run();
}

/** Signs this browser in to the one customer. */
async function signIn(db, page, origin) {
  const session = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO session(sessionToken,userId,expires) VALUES(?,'customer',?)",
    )
    .bind(session, Date.now() + 300000)
    .run();
  await page
    .context()
    .addCookies([
      { name: "authjs.session-token", value: session, url: origin },
    ]);
}

const desktopPhotos = [
  ["family.jpg", "jeseň.jpg"],
  ["products/custom.jpg", "bicykel.jpg"],
];
const photos = (entries) =>
  entries.map(([path, name]) => ({
    name,
    mimeType: "image/jpeg",
    buffer: readFileSync("public/" + path),
  }));

for (const locale of ["en", "sk"]) {
  const en = locale === "en";
  test(
    locale + " update one bag on two signed-in devices and finish on either",
    async (t) => {
      const { db, mf, origin, close } = await startShop({ checkout: true });
      t.after(close);
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
      });
      t.after(() => browser.close());
      const errors = [];
      t.after(() => assert.deepEqual(errors, []));
      async function device(width, height) {
        const ctx = await browser.newContext({
          baseURL: origin,
          viewport: { width, height },
          reducedMotion: "reduce",
        });
        await ctx.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin
            ? route.continue()
            : route.abort(),
        );
        const page = await ctx.newPage();
        page.setDefaultTimeout(20000);
        page.on("pageerror", (error) => errors.push(error.message));
        return page;
      }
      const desktop = await device(1440, 940);
      const phone = await device(390, 844);
      await customer(db);
      await signIn(db, desktop, origin);
      await signIn(db, phone, origin);
      await db
        .prepare(
          `UPDATE product SET size='{"options":[{"dimensions":[100,150],"common":true},{"dimensions":[150,200]}]}'`,
        )
        .run();
      await db
        .prepare(`UPDATE product SET configuration=?`)
        .bind(
          JSON.stringify([
            {
              id: "note",
              name: { en: "Note", sk: "Poznámka" },
              type: "textarea",
              required: false,
            },
          ]),
        )
        .run();
      const read = async () =>
        JSON.parse(
          await db
            .prepare("select cart c from user where id='customer'")
            .first("c"),
        ).items[0];
      const main = desktop.locator("main");
      const path = en ? "/en/order" : "/sk/objednavka";
      await desktop.goto(path);
      const upload = async (page, files) =>
        page.locator("main input[type=file]").setInputFiles(photos(files));
      const count = (page, file) =>
        page.getByRole("textbox", { name: new RegExp(file) });
      const ready = (page) =>
        page.getByRole("button", {
          name: en ? "Continue" : "Pokračovať",
          disabled: false,
        });
      await upload(desktop, desktopPhotos);
      await leaveFiles(desktop);
      await ready(desktop).waitFor();
      await phone.goto(path);
      await ready(phone).waitFor();
      const original = (await read()).files.items[0].s3Key;
      const download = "/api/s3/download?key=" + encodeURIComponent(original);
      const stranger = await device(375, 812);
      assert.equal((await stranger.request.get(download)).status(), 404);
      assert.equal((await phone.request.get(download)).status(), 200);
      await showPhotos(desktop);
      await showPhotos(phone);
      await count(phone, "jeseň").fill("3");
      await desktop.waitForFunction(() =>
        [...document.querySelectorAll("main input")].some(
          (input) => input.value === "3",
        ),
      );
      await hidePhotos(desktop);
      await hidePhotos(phone);
      await main.getByRole("radio", { name: "15 × 20 cm" }).click();
      await phone
        .getByRole("radio", { name: "15 × 20 cm", checked: true })
        .waitFor();
      await showPhotos(desktop);
      await showPhotos(phone);
      await phone.context().setOffline(true);
      await count(desktop, "bicykel").fill("2");
      await main
        .getByText(en ? "5 prints" : "5 výtlačkov", { exact: true })
        .waitFor();
      await phone.context().setOffline(false);
      await phone
        .getByText(en ? "5 prints" : "5 výtlačkov", { exact: true })
        .waitFor();
      await phone
        .getByRole("textbox", { name: /bicykel/ })
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      if (en) {
        for (const page of [phone, desktop]) {
          await page.getByRole("button", { name: /Open jeseň.jpg/ }).click();
        }
        const dialog = phone.getByRole("dialog");
        await dialog.getByRole("slider").waitFor();
        await dialog.getByRole("slider").press("End");
        await dialog.getByRole("button", { name: "Save crop" }).click();
        await desktop
          .getByRole("dialog")
          .getByText(/cut off the left and 0 cm off the right/)
          .waitFor();
        for (const page of [phone, desktop])
          await page
            .getByRole("dialog")
            .getByRole("button", { name: "Close" })
            .click();
        assert.equal((await read()).files.items[0].crop.x, 100);
      }
      await hidePhotos(desktop);
      await hidePhotos(phone);
      await phone.locator('button[title="jeseň.jpg"]').click();
      const frame = phone.getByRole("button", {
        name: en ? "See it framed" : "Ukážka v ráme",
      });
      await frame.waitFor();
      await phone.waitForLoadState("networkidle");
      const extra = [];
      const record = (request) => {
        if (request.resourceType() === "image" || request.method() !== "GET")
          extra.push(request.url());
      };
      phone.on("request", record);
      await frame.click();
      const canvas = phone.getByRole("dialog").locator("canvas");
      await canvas.waitFor();
      assert.equal(await canvas.getAttribute("aria-label"), "jeseň.jpg");
      await phone.keyboard.press("Escape");
      await canvas.waitFor({ state: "detached" });
      phone.off("request", record);
      assert.deepEqual(extra, []);
      for (const device of [desktop, phone])
        await device
          .locator("main summary", {
            hasText: en ? "More options" : "Ďalšie možnosti",
          })
          .click();
      const note = phone.locator("main textarea");
      await note.fill("Gloss");
      await note.press("Tab");
      await desktop.waitForFunction(
        () => document.querySelector("main textarea")?.value === "Gloss",
      );
      assert.equal((await read()).configuration[0].value, "Gloss");
      await desktop.close();
      const incoming = Array.from({ length: 10 }, (_, i) => [
        "design/butterfly.jpg",
        "photo-" + i + ".jpg",
      ]);
      let puts = 0;
      await phone.route("**/api/s3/single-part?*", async (route) => {
        if (++puts === 1) {
          await route.fetch();
          return route.abort("connectionreset");
        }
        return route.continue();
      });
      await upload(phone, incoming);
      await phone
        .getByText(en ? "15 prints" : "15 výtlačkov", { exact: true })
        .waitFor();
      await ready(phone).click();
      await phone.locator("input[name=phone]").waitFor();
      assert.equal((await read()).files.items.length, 12);
      assert.equal(
        (await (await mf.getR2Bucket("PHOTOS")).list({ prefix: "original/" }))
          .objects.length,
        12,
      );
      const laptop = await desktop.context().newPage();
      await laptop.goto(path);
      await laptop
        .getByText(en ? "15 prints" : "15 výtlačkov", { exact: true })
        .waitFor();
      await showPhotos(laptop);
      await count(laptop, "jeseň").fill("4");
      await phone
        .getByText(en ? /15 × 20 cm · 16 prints/ : /15 × 20 cm · 16 výtlačkov/)
        .waitFor();
    },
  );
}

test("links from the removed QR sharing no longer open a bag", async (t) => {
  const { db, mf, origin, close } = await startShop();
  t.after(close);
  const { AUTH_SECRET } = await mf.getBindings();
  const account = crypto.randomUUID();
  const device = crypto.randomUUID();
  const cart = {
    id: crypto.randomUUID(),
    saved: new Date().toISOString(),
    items: [{ id: "private", productId: "sample" }],
    share: {
      id: crypto.randomUUID(),
      item: "private",
      device,
      expires: Date.now() + 600000,
    },
  };
  await db
    .prepare('INSERT INTO "guest-cart"(id,content) VALUES(?,?)')
    .bind(account, JSON.stringify(cart))
    .run();
  const access = await encode({
    secret: AUTH_SECRET,
    salt: "pixea:cart:access",
    maxAge: 600,
    token: { source: "guest", account, cart: cart.id, id: device },
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ baseURL: origin });
  assert.equal((await page.goto("/phone/en#old")).status(), 404);
  await page
    .context()
    .addCookies([{ url: origin, name: "pixea-cart", value: access }]);
  assert.equal((await page.request.get("/api/phone")).status(), 410);
  await page.goto("/en/order");
  await page.getByText(/no longer active/).waitFor();
  await page.getByRole("button", { name: "My bag" }).click();
  await page.locator("main input[type=file]").waitFor({ state: "attached" });
  // A bag that was being shared stays with its owner.
  const owner = await browser.newPage({ baseURL: origin });
  await owner
    .context()
    .addCookies([{ url: origin, name: "cartId", value: account }]);
  const own = await owner.request.get("/api/phone?item=private");
  assert.equal(own.status(), 200);
  assert.equal((await own.json()).item.id, "private");
});

test("signing in by email opens every item on both devices, with live edits", async (t) => {
  const { db, origin, close, mail } = await startShop({ checkout: true });
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const device = () =>
    browser.newPage({
      baseURL: origin,
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
  const first = await device();
  const second = await device();
  const tagged = await cameraJpeg("public/products/custom.jpg");
  for (const entry of desktopPhotos) {
    await first.goto(
      "/en/order/item/" + crypto.randomUUID() + "?productId=sample",
    );
    const [file] = photos([entry]);
    if (entry === desktopPhotos[1]) file.buffer = tagged;
    await first.locator("main input[type=file]").setInputFiles(file);
    await leaveFiles(first);
    await first
      .getByRole("button", { name: "Continue", disabled: false })
      .click();
    await first.waitForURL(/bag=1/);
  }
  async function verify(page) {
    await page.goto(
      "/en/order/item/" + crypto.randomUUID() + "?productId=sample",
    );
    await page.getByText("Photos on another device?").waitFor();
    await page
      .locator("main")
      .getByRole("link", { name: "Sign in", exact: true })
      .click();
    await page.waitForURL(/\/en\/auth\?/);
    const main = page.locator("main");
    const submit = main.locator(
      "form:has(input:not([type=hidden])) button[type=submit]",
    );
    await main.locator("input[type=email]").fill("multiple@example.invalid");
    await submit.click();
    const input = main.locator("input[name=token]");
    await input.waitFor();
    await input.fill(
      mail
        .at(-1)
        .text.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)[0]
        .replace("-", ""),
    );
    await submit.click();
    // Phones fold the photo names away on this step.
    for (const name of ["bicykel.jpg", "jeseň.jpg"])
      await main
        .getByText(name, { exact: true })
        .waitFor({ state: "attached" });
    await main.locator("input[name=phone]").waitFor();
  }
  await verify(first);
  await verify(second);
  const edits = (page) => page.getByRole("link", { name: "Edit item" });
  await edits(second).first().click();
  await second.getByRole("textbox", { name: /jeseň/ }).fill("4");
  await first.getByText(/· 4 prints/).waitFor();
  await second.goto("/en/order?bag=1");
  await second
    .getByText("bicykel.jpg", { exact: true })
    .waitFor({ state: "attached" });
  await edits(second).last().click();
  await second.getByRole("textbox", { name: /bicykel/ }).waitFor();
  const source = await (await second.reload()).text();
  assert.match(source, /bicykel\.jpg/);
  assert.doesNotMatch(
    source,
    /Fixture Camera|Private Author|ExposureTime|checksum/,
  );
  await second.getByRole("textbox", { name: /bicykel/ }).fill("5");
  await first.getByText(/· 5 prints/).waitFor();
  const cart = JSON.parse(
    await db
      .prepare("SELECT cart FROM user WHERE email='multiple@example.invalid'")
      .first("cart"),
  );
  assert.equal(cart.items.length, 2);
  const saved = cart.items[1].files.items[0];
  assert.equal(saved.pieces, 5);
  await checkRecord(saved, tagged);
  assert.ok(!source.includes(saved.metadata.checksum));
  const live = await second.request.get("/api/phone", {
    params: { item: cart.items[1].id },
  });
  assert.equal(live.status(), 200);
  const view = await live.json();
  assert.equal(view.cents, Math.round(cart.items[1].price * 100));
  assert.deepEqual(view.item.files.items[0].metadata, {
    width: saved.metadata.width,
    height: saved.metadata.height,
  });
  await second.getByRole("button", { name: "See it framed" }).click();
  const canvas = second.getByRole("dialog").locator("canvas");
  await canvas.waitFor();
});

test("the first photo can come from a phone, and the size shown is the size saved", async (t) => {
  const { db, origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  await db
    .prepare(
      `UPDATE product SET size='{"options":[{"dimensions":[90,130]},{"dimensions":[100,150],"common":true},{"dimensions":[200,300]}]}'`,
    )
    .run();
  await customer(db);
  const desktop = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  desktop.setDefaultTimeout(20000);
  await signIn(db, desktop, origin);
  await desktop.goto(origin + "/en/order");
  const main = desktop.locator("main");
  const picked = (name) => main.getByRole("radio", { name, checked: true });
  const saved = async () =>
    JSON.parse(
      await db
        .prepare("select cart from user where id='customer'")
        .first("cart"),
    ).items[0].size?.dimensions;
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await signIn(db, phone, origin);
  await phone.goto(origin + "/en/order");
  await phone
    .locator('main input[type="file"]')
    .setInputFiles(photos([desktopPhotos[0]]));
  await main.getByText("1 print", { exact: true }).waitFor();
  const next = main.getByRole("button", { name: "Continue", disabled: false });
  await next.waitFor();
  // The shop marks this one as the most common.
  await picked("10 × 15 cm").waitFor();
  assert.deepEqual(await saved(), [100, 150]);
  await main.getByRole("radio", { name: "20 × 30 cm" }).click();
  await picked("20 × 30 cm").waitFor();
  await next.waitFor();
  assert.deepEqual(await saved(), [200, 300]);
  await main.locator("figcaption").getByText("20 × 30 cm").waitFor();
});
