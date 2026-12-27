import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import QRCode from "qrcode";
import { cameraJpeg, checkRecord } from "../tests/photo-metadata.mjs";
import { startShop } from "./local.mjs";

// Photos, copies and the link to another device wait behind one button.
const showPhotos = (page) =>
  page
    .getByRole("button", { name: /^(Edit photos|Upraviť fotky)$/ })
    .last()
    .click();
const hidePhotos = (page) =>
  page.getByRole("button", { name: /^(Done|Hotovo)$/ }).click();

async function pair(page, origin, locale) {
  const button = page.getByRole("button", {
    name:
      locale === "en" ? "Open on another device" : "Otvoriť na inom zariadení",
  });
  let token;
  const route = async (request) => {
    if (!request.request().headers()["next-action"]) return request.fallback();
    const response = await request.fetch();
    token ??= (await response.text()).match(/"token":"([^"]+)"/)?.[1];
    await request.fulfill({ response });
  };
  await button
    .or(page.getByRole("button", { name: /^(Edit photos|Upraviť fotky)$/ }))
    .first()
    .waitFor();
  if (!(await button.count())) await showPhotos(page);
  const address = page.url().split("#")[0];
  await page.route(address, route);
  await button.click();
  const dialog = page.getByRole("dialog");
  if (process.env.PIXEA_REVIEW_EVIDENCE)
    await page.screenshot({
      path: "docs/ux/review/02/" + locale + "-continue.png",
      animations: "disabled",
    });
  await dialog
    .getByRole("button", {
      name: locale === "en" ? "Show QR code" : "Zobraziť QR kód",
    })
    .click();
  await page.getByRole("dialog").locator("img").waitFor();
  await page.unroute(address, route);
  assert.ok(token);
  const link = origin + "/phone/" + locale + "#" + token;
  const image = page.getByRole("dialog").locator("img");
  const { size, data } = QRCode.create(link, {
    errorCorrectionLevel: "L",
  }).modules;
  const pixels = await image.evaluate(async (img, size) => {
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const context = canvas.getContext("2d");
    context.drawImage(img, 0, 0);
    const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const at = (i) => Math.floor(((i + 4.5) * canvas.width) / (size + 8));
    return Array.from({ length: size * size }, (_, i) =>
      Number(
        rgba[4 * (at(Math.floor(i / size)) * canvas.width + at(i % size))] <
          128,
      ),
    );
  }, size);
  assert.deepEqual(pixels, [...data]);
  return link;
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
  const guest = locale === "en";
  test(
    locale +
      " update a private bag on two devices, continue independently and revoke access",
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
      if (!guest) {
        const session = crypto.randomUUID();
        await db
          .prepare(
            "INSERT INTO user(id,email,emailVerified,role) VALUES('customer','test@example.invalid',?,'customer')",
          )
          .bind(Date.now())
          .run();
        await db
          .prepare(
            "INSERT INTO session(sessionToken,userId,expires) VALUES(?,'customer',?)",
          )
          .bind(session, Date.now() + 300000)
          .run();
        await desktop
          .context()
          .addCookies([
            { name: "authjs.session-token", value: session, url: origin },
          ]);
      }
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
            .prepare(
              guest
                ? `select content c from "guest-cart" where json_array_length(content,'$.items')>0`
                : `select cart c from user where id='customer'`,
            )
            .first("c"),
        ).items[0];
      const main = desktop.locator("main");
      const path = guest ? "/en/order" : "/sk/objednavka";
      await desktop.goto(path);
      const upload = async (page, files) =>
        page.locator("main input[type=file]").setInputFiles(photos(files));
      const count = (page, file) =>
        page.getByRole("textbox", { name: new RegExp(file) });
      const ready = (page) =>
        page.getByRole("button", {
          name: guest ? "Continue" : "Pokračovať",
          disabled: false,
        });
      await upload(desktop, desktopPhotos);
      await ready(desktop).waitFor();
      const capture = async (page, name) => {
        if (!process.env.PIXEA_REVIEW_EVIDENCE) return;
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: "docs/ux/review/02/" + locale + "-" + name + ".png",
          animations: "disabled",
        });
      };
      const url = await pair(desktop, origin, locale);
      await capture(desktop, "share");
      await phone.goto(url);
      const accept = guest ? "Open bag" : "Otvoriť košík";
      await phone
        .getByRole("button", { name: accept, disabled: false })
        .waitFor();
      await capture(phone, "join");
      await phone
        .getByRole("button", { name: accept, disabled: false })
        .click();
      await ready(phone).waitFor();
      assert.equal(new URL(phone.url()).hash, "");
      assert.equal(
        await phone
          .getByRole("button", {
            name: guest
              ? "Open on another device"
              : "Otvoriť na inom zariadení",
          })
          .count(),
        0,
      );
      const repeat = await device(375, 812);
      await repeat.goto(url);
      await repeat
        .getByRole("button", { name: accept, disabled: false })
        .click();
      await repeat
        .getByText(guest ? /no longer active/ : /odkaz už neplatí/)
        .waitFor();
      assert.equal(
        (await repeat.context().cookies()).some((c) => c.name === "pixea-cart"),
        false,
      );
      await desktop
        .getByRole("button", {
          name: guest ? "Revoke access" : "Zrušiť prístup",
        })
        .waitFor();
      const original = (await read()).files.items[0].s3Key;
      const download = "/api/s3/download?key=" + encodeURIComponent(original);
      assert.equal((await repeat.request.get(download)).status(), 404);
      assert.equal((await phone.request.get(download)).status(), 200);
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
        .getByText(guest ? "5 prints" : "5 výtlačkov", { exact: true })
        .waitFor();
      await phone.context().setOffline(false);
      await phone
        .getByText(guest ? "5 prints" : "5 výtlačkov", { exact: true })
        .waitFor();
      await phone
        .getByRole("textbox", { name: /bicykel/ })
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await capture(phone, "shared");
      if (guest) {
        for (const page of [phone, desktop]) {
          await page.getByRole("button", { name: /Open jeseň.jpg/ }).click();
        }
        const dialog = phone.getByRole("dialog");
        await dialog.getByRole("button", { name: "Adjust crop" }).click();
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
        name: guest ? "See it framed" : "Ukážka v ráme",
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
      await capture(phone, "frame-device");
      await phone.keyboard.press("Escape");
      await canvas.waitFor({ state: "detached" });
      phone.off("request", record);
      assert.deepEqual(extra, []);
      for (const device of [desktop, phone])
        await device
          .locator("main summary", {
            hasText: guest ? "More options" : "Ďalšie možnosti",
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
        .getByText(guest ? "15 prints" : "15 výtlačkov", { exact: true })
        .waitFor();
      await ready(phone).click();
      await phone
        .getByText(guest ? /Complete checkout/ : /Objednávku dokončíte/)
        .waitFor();
      assert.equal(
        await phone.locator("input[name=phone], input[type=email]").count(),
        0,
      );
      assert.equal((await read()).files.items.length, 12);
      assert.equal(
        (await (await mf.getR2Bucket("PHOTOS")).list({ prefix: "original/" }))
          .objects.length,
        12,
      );
      const laptop = await desktop.context().newPage();
      await laptop.goto(path);
      await laptop
        .getByText(guest ? "15 prints" : "15 výtlačkov", { exact: true })
        .waitFor();
      await showPhotos(laptop);
      await count(laptop, "jeseň").fill("4");
      await phone
        .getByText(
          guest ? /15 × 20 cm · 16 prints/ : /15 × 20 cm · 16 výtlačkov/,
        )
        .waitFor();
      await laptop
        .getByRole("button", {
          name: guest ? "Revoke access" : "Zrušiť prístup",
        })
        .click();
      await phone
        .getByText(guest ? /no longer active/ : /odkaz už neplatí/)
        .waitFor();
      assert.equal((await phone.request.get(download)).status(), 404);
      assert.equal((await phone.request.get("/api/phone")).status(), 410);
      await phone
        .getByRole("button", { name: guest ? "My bag" : "Môj košík" })
        .click();
      await phone
        .locator("main input[type=file]")
        .waitFor({ state: "attached" });
      assert.equal(await count(phone, "jeseň").count(), 0);
    },
  );
}

test("a guest can start with an empty bag and expired invitations cannot be redeemed", async (t) => {
  const { db, origin, close } = await startShop();
  t.after(close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const desktop = await browser.newPage({ baseURL: origin });
  const phone = await browser.newPage({ baseURL: origin });
  await desktop.goto("/en/order");
  const link = await pair(desktop, origin, "en");
  await phone.goto(origin + "/phone/en#invalid-invitation");
  await phone
    .getByRole("button", { name: "Open bag", disabled: false })
    .click();
  await phone.getByText(/no longer active/).waitFor();
  assert.equal(
    (await phone.context().cookies()).some((c) => c.name === "pixea-cart"),
    false,
  );
  await db
    .prepare(
      `update "guest-cart" set content=json_set(content,'$.share.expires',0)`,
    )
    .run();
  await phone.goto(link);
  await phone
    .getByRole("button", { name: "Open bag", disabled: false })
    .click();
  await phone.getByText(/no longer active/).waitFor();
  const { saved } = await db
    .prepare(
      `select json_extract(content,'$.saved') as saved from "guest-cart"`,
    )
    .first();
  const status = await desktop.request.get("/api/phone", { params: { saved } });
  assert.equal(status.status(), 204);
  await desktop.getByRole("dialog").locator("img").waitFor({ state: "hidden" });
  await desktop.keyboard.press("Escape");
  const fresh = await pair(desktop, origin, "en");
  await desktop.close();
  await phone.goto(fresh);
  await phone
    .getByRole("button", { name: "Open bag", disabled: false })
    .click();
  await phone
    .locator("main input[type=file]")
    .setInputFiles(photos(desktopPhotos));
  await phone.getByText("2 prints", { exact: true }).waitFor();
  await phone.reload();
  await phone.getByText("2 prints", { exact: true }).waitFor();
});

test("email and QR open every item, with live edits and owner-only checkout", async (t) => {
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
  const third = await device();
  const tagged = await cameraJpeg("public/products/custom.jpg");
  for (const entry of desktopPhotos) {
    await first.goto(
      "/en/order/item/" + crypto.randomUUID() + "?productId=sample",
    );
    const [file] = photos([entry]);
    if (entry === desktopPhotos[1]) file.buffer = tagged;
    await first.locator("main input[type=file]").setInputFiles(file);
    await first
      .getByRole("button", { name: "Continue", disabled: false })
      .click();
    await first.waitForURL(/bag=1/);
  }
  async function verify(page) {
    await page.getByRole("button", { name: "Open on another device" }).click();
    const dialog = page.getByRole("dialog");
    if (process.env.PIXEA_REVIEW_EVIDENCE && page === first)
      await page.screenshot({
        path: "docs/ux/review/02/en-email-choice.png",
        animations: "disabled",
      });
    await dialog.getByRole("link", { name: "Sign in with email" }).click();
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
  if (process.env.PIXEA_REVIEW_EVIDENCE) {
    await first.goto("/sk/objednavka?bag=1");
    await first
      .getByRole("button", { name: "Otvoriť na inom zariadení" })
      .click();
    await first.getByRole("dialog").waitFor();
    await first.screenshot({
      path: "docs/ux/review/02/sk-email-choice.png",
      animations: "disabled",
    });
    await first.goto("/en/order?bag=1");
  }
  await verify(first);
  await second.goto("/en/order");
  await verify(second);
  const edits = (page) => page.getByRole("link", { name: "Edit item" });
  await edits(second).first().click();
  await second.getByRole("textbox", { name: /jeseň/ }).fill("4");
  await first.getByText(/· 4 prints/).waitFor();
  const invite = await pair(first, origin, "en");
  await third.goto(invite);
  await third
    .getByRole("button", { name: "Open bag", disabled: false })
    .click();
  await third.getByText("bicykel.jpg", { exact: true }).waitFor();
  await third.getByText("jeseň.jpg", { exact: true }).waitFor();
  assert.equal(await edits(third).count(), 2);
  assert.equal(await third.locator("input[name=phone]").count(), 0);
  await edits(third).last().click();
  await third.getByRole("textbox", { name: /bicykel/ }).waitFor();
  const source = await (await third.reload()).text();
  assert.match(source, /bicykel\.jpg/);
  assert.doesNotMatch(
    source,
    /Fixture Camera|Private Author|ExposureTime|checksum/,
  );
  await third.getByRole("textbox", { name: /bicykel/ }).fill("5");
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
  const live = await third.request.get("/api/phone", {
    params: { item: cart.items[1].id },
  });
  assert.equal(live.status(), 200);
  const view = await live.json();
  assert.equal(view.cents, Math.round(cart.items[1].price * 100));
  assert.deepEqual(view.item.files.items[0].metadata, {
    width: saved.metadata.width,
    height: saved.metadata.height,
  });
  await third.getByRole("button", { name: "See it framed" }).click();
  const canvas = third.getByRole("dialog").locator("canvas");
  await canvas.waitFor();
  await first.getByRole("button", { name: "Revoke access" }).click();
  await third.getByText(/no longer active/).waitFor();
  await canvas.waitFor({ state: "detached" });
  assert.equal((await third.request.get("/api/phone")).status(), 410);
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
  const desktop = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  desktop.setDefaultTimeout(20000);
  await desktop.goto(origin + "/en/order");
  const main = desktop.locator("main");
  const picked = (name) => main.getByRole("radio", { name, checked: true });
  const saved = async () =>
    JSON.parse(
      await db
        .prepare(
          `select content from "guest-cart" where json_array_length(content,'$.items')>0`,
        )
        .first("content"),
    ).items[0].size?.dimensions;
  const link = await pair(desktop, origin, "en");
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await phone.goto(link);
  await phone
    .getByRole("button", { name: "Open bag", disabled: false })
    .click();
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
