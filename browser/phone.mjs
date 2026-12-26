import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import QRCode from "qrcode";
import { startShop } from "./local.mjs";

async function pair(page, origin, locale) {
  const button = page.getByRole("button", {
    name: locale === "en" ? "Upload from phone" : "Nahrať z telefónu",
  });
  let token;
  const route = async (request) => {
    if (!request.request().headers()["next-action"]) return request.fallback();
    const response = await request.fetch();
    token ??= (await response.text()).match(/"token":"([^"]+)"/)?.[1];
    await request.fulfill({ response });
  };
  await page.route(page.url(), route);
  await button.click();
  await page.getByRole("dialog").locator("img").waitFor();
  await page.unroute(page.url(), route);
  assert.ok(token);
  const link = origin + "/phone/" + locale + "#" + token;
  const image = page.getByRole("dialog").locator("img");
  const { size, data } = QRCode.create(link).modules;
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
      " add ten photos from one phone without granting access to the order",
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
      await main
        .locator('input[type="file"]')
        .setInputFiles(photos(desktopPhotos));
      await main
        .getByText(guest ? "2 prints" : "2 výtlačky", { exact: true })
        .waitFor();
      await main.getByRole("radio", { name: "15 × 20 cm" }).click();
      await main
        .getByRole("radio", { name: "15 × 20 cm", checked: true })
        .waitFor();
      const before = await read();
      const url = await pair(desktop, origin, locale);
      const code = desktop.getByRole("dialog");
      const choose = phone.getByRole("button", {
        name: guest ? "Choose photos" : "Vybrať fotky",
      });
      let authorization;
      phone.on("request", (request) => {
        if (
          request.method() === "POST" &&
          request.url() === origin + "/api/phone"
        )
          authorization = request.headers();
      });
      await phone.goto(url);
      await choose.waitFor();
      assert.equal(new URL(phone.url()).hash, "");
      assert.equal(
        (await phone.context().cookies()).some((c) => c.name === "cartId"),
        false,
      );
      assert.equal(await phone.locator("a, input[type=email]").count(), 0);
      assert.doesNotMatch(
        await phone.locator("main").innerText(),
        /jeseň|bicykel|test@example/,
      );
      const auth = {
        authorization: authorization.authorization,
        "x-device": authorization["x-device"],
      };
      const request = phone.context().request;
      const other = await request.post("/api/phone", {
        headers: { ...auth, "x-device": crypto.randomUUID() },
      });
      assert.equal(other.status(), 410);
      assert.equal(
        (await request.get("/api/phone", { headers: auth })).status(),
        405,
      );
      const key = before.files.items[0].s3Key;
      for (const url of [
        "/api/s3/thumbnail/" + key,
        "/api/s3/download?key=" + key,
      ]) {
        assert.equal((await request.get(url, { headers: auth })).status(), 404);
      }
      await code.waitFor({ state: "hidden" });
      await phone.reload();
      await choose.waitFor();
      let interrupted = 0;
      await phone.route("**/api/phone", async (route) => {
        const req = route.request();
        if (
          req.method() === "PUT" &&
          req.headers()["x-photo-name"] === "album-1.jpg" &&
          ++interrupted <= 3
        ) {
          if (interrupted === 1)
            assert.equal((await route.fetch()).status(), 204);
          return route.abort("connectionreset");
        }
        return route.fallback();
      });
      const incoming = Array.from({ length: 10 }, (_, i) => [
        "products/custom.jpg",
        "album-" + (i + 1) + ".jpg",
      ]);
      await phone.locator('input[type="file"]').setInputFiles(photos(incoming));
      const retry = phone.getByRole("button", {
        name: guest ? "Retry" : "Skúsiť znova",
      });
      await retry.waitFor();
      await main.getByRole("textbox", { name: /jeseň.jpg/ }).fill("3");
      await phone
        .getByText(guest ? "Uploaded 9 of 10" : "Nahrané 9 z 10")
        .waitFor();
      await retry.click();
      await phone
        .getByText(guest ? "Uploaded 10 of 10" : "Nahrané 10 z 10")
        .waitFor();
      const progress = phone.getByRole("progressbar", {
        name: guest ? "Uploaded 10 of 10" : "Nahrané 10 z 10",
      });
      assert.equal(await progress.getAttribute("aria-valuenow"), "10");
      assert.equal(await progress.getAttribute("aria-valuemax"), "10");
      assert.equal(interrupted, 4);
      await main
        .getByText(guest ? "14 prints" : "14 výtlačkov", { exact: true })
        .waitFor();
      const after = await read();
      assert.equal(after.id, before.id);
      assert.deepEqual(after.size.dimensions, [150, 200]);
      assert.deepEqual(
        after.files.items.map((file) => file.name),
        [...desktopPhotos, ...incoming].map(([, name]) => name),
      );
      assert.equal(after.files.items[0].pieces, 3);
      assert.equal(after.price, 28);
      assert.equal(
        new Set(after.files.items.map((file) => file.s3Key)).size,
        12,
      );
      const originals = async () =>
        (await (await mf.getR2Bucket("PHOTOS")).list({ prefix: "original/" }))
          .objects.length;
      assert.equal(await originals(), 12);
      if (guest) {
        await main.getByRole("button", { name: "Done" }).click();
        await main.getByRole("button", { name: "Upload from phone" }).waitFor();
      } else {
        await main.getByRole("button", { name: "Pokračovať" }).click();
        await main.locator("input[name=phone]").fill("+421 900 000 000");
        await main.locator("input[value=zbox]").check();
        await main.locator("select[name=point]").selectOption("Z001");
        await main
          .getByRole("button", { name: "Skontrolovať objednávku" })
          .click();
        await main.getByRole("checkbox").check();
        await main
          .getByRole("button", { name: "Objednať s povinnosťou platby" })
          .click();
        await desktop.waitForURL(/\/sk\/potvrdenie\//);
      }
      await phone
        .locator('input[type="file"]')
        .setInputFiles(photos([["family.jpg", "late.jpg"]]));
      await phone
        .getByText(guest ? /Scan a new code/ : /naskenujte nový kód/)
        .waitFor();
      await phone
        .getByText(guest ? "Not uploaded" : "Nenahraná", { exact: true })
        .waitFor();
      assert.equal(await originals(), 12);
      assert.equal(
        (await request.post("/api/phone", { headers: auth })).status(),
        410,
      );
    },
  );
}

test("dismissing the QR, expiry and changing the product each invalidate the old link", async (t) => {
  const { db, origin, mf, close } = await startShop();
  t.after(close);
  await db
    .prepare(
      `INSERT INTO product(id,name,slug,size,status,files,pricing)
    VALUES('other','{"en":"Poster","sk":"Plagát"}','{"en":"poster","sk":"plagat"}',
    '{"options":[{"dimensions":[200,300]}]}','active','{"piecePerFile":true}',
    '{"formula":"files.totalPieces * 3"}')`,
    )
    .run();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const desktop = await browser.newPage({ baseURL: origin });
  desktop.setDefaultTimeout(20000);
  await desktop.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  await desktop.goto("/en/order/item/test?productId=sample");
  const phone = await browser.newContext({ baseURL: origin });
  const claim = (url) => ({
    authorization: "Bearer " + new URL(url).hash.slice(1),
    "x-device": crypto.randomUUID(),
  });
  const connect = (headers) => phone.request.post("/api/phone", { headers });
  const start = desktop.getByRole("button", { name: "Upload from phone" });
  const first = claim(await pair(desktop, origin, "en"));
  await desktop.keyboard.press("Escape");
  await start.waitFor();
  assert.equal((await connect(first)).status(), 410);
  assert.equal(
    await db
      .prepare(
        `select json_array_length(content,'$.items') n from "guest-cart"`,
      )
      .first("n"),
    0,
  );
  const second = claim(await pair(desktop, origin, "en"));
  await db
    .prepare(
      `update "guest-cart" set content=json_set(content,'$.items[0].phone.expires',0)`,
    )
    .run();
  assert.equal((await connect(second)).status(), 410);
  await start.waitFor();
  const last = claim(await pair(desktop, origin, "en"));
  assert.equal((await connect(last)).status(), 200);
  const add = () =>
    phone.request.put("/api/phone", {
      headers: {
        ...last,
        "x-upload-id": crypto.randomUUID(),
        "x-photo-name": "home.jpg",
        "content-type": "image/jpeg",
      },
      data: readFileSync("public/family.jpg"),
    });
  assert.equal((await add()).status(), 204);
  await desktop.getByRole("button", { name: "Open home.jpg" }).waitFor();
  await db
    .prepare(
      `update product set files='{"piecePerFile":true,"max":1}' where id='sample'`,
    )
    .run();
  assert.equal((await add()).status(), 409);
  await desktop
    .getByRole("combobox", { name: "Product" })
    .selectOption("other");
  await start.waitFor();
  assert.equal((await add()).status(), 410);
  assert.equal(
    (await (await mf.getR2Bucket("PHOTOS")).list({ prefix: "original/" }))
      .objects.length,
    1,
  );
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
  // The shop marks this one as the most common.
  await picked("10 × 15 cm").waitFor();
  const link = await pair(desktop, origin, "en");
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await phone.goto(link);
  await phone
    .locator('input[type="file"]')
    .setInputFiles(photos([desktopPhotos[0]]));
  await main.getByText("1 print", { exact: true }).waitFor();
  const next = main.getByRole("button", { name: "Continue", disabled: false });
  await next.waitFor();
  assert.deepEqual(await saved(), [100, 150]);
  await main.getByRole("radio", { name: "20 × 30 cm" }).click();
  await picked("20 × 30 cm").waitFor();
  await next.waitFor();
  assert.deepEqual(await saved(), [200, 300]);
  await main.getByText("20 × 30 cm next to").waitFor();
});
