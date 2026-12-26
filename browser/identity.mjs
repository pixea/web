import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

const customer = "customer+prints@example.invalid";
const path = "/sk/objednavka/polozka/print?productId=sample&from=bag";
const manifest = JSON.parse(
  readFileSync(".next/server/server-reference-manifest.json", "utf8"),
);

function lastCode(mail) {
  const match = mail.at(-1)?.text.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
  assert.ok(match);
  return match[0].replace("-", "");
}

async function action(context, name, ...args) {
  const [id] = Object.entries(manifest.node).find(
    ([, v]) => v.exportedName === name,
  );
  const response = await context.request.post(path, {
    headers: {
      "next-action": id,
      "content-type": "text/plain;charset=UTF-8",
      accept: "text/x-component",
      origin: new URL(context.pages()[0].url()).origin,
    },
    data: JSON.stringify(["print", "sample", ...args]),
  });
  assert.equal(response.status(), 200);
  assert.doesNotMatch(await response.text(), /^\d+:E\{/m);
}

async function verify(shop, context, email = customer) {
  const { csrfToken } = await (
    await context.request.get("/api/auth/csrf")
  ).json();
  const start = await context.request.post("/api/auth/signin/resend", {
    form: { csrfToken, email, callbackUrl: path },
    maxRedirects: 0,
  });
  assert.equal(start.status(), 302);
  const callback =
    "/api/auth/callback/resend?" +
    new URLSearchParams({
      email,
      callbackUrl: path,
      token: lastCode(shop.mail),
    });
  return () => context.request.get(callback, { maxRedirects: 0 });
}

async function fixture(t) {
  const shop = await startShop();
  t.after(shop.close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  async function visit(url = path) {
    const context = await browser.newContext({
      baseURL: shop.origin,
      viewport: { width: 390, height: 844 },
    });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === shop.origin
        ? route.continue()
        : route.abort(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    return { context, page };
  }
  const account = async () =>
    JSON.parse(
      await shop.db
        .prepare("SELECT cart FROM user WHERE email=?")
        .bind(customer)
        .first("cart"),
    );
  return { ...shop, visit, account };
}

test("a guest can retry email verification and reopen the same private print on another device", async (t) => {
  const shop = await fixture(t);
  const { context, page } = await shop.visit();
  const cookie = (await context.cookies()).find((c) => c.name === "cartId");
  assert.ok(cookie?.httpOnly);
  const bytes = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      return canvas.toDataURL("image/jpeg").split(",")[1];
    }),
    "base64",
  );
  const { url } = await (
    await context.request.post("/api/s3/single-part", {
      data: { contentType: "image/jpeg", fileSize: bytes.length },
    })
  ).json();
  const put = await context.request.put(url, {
    headers: { "content-type": "image/jpeg" },
    data: bytes,
  });
  assert.equal(put.status(), 200);
  const s3Key = new URL(url, shop.origin).searchParams.get("key");
  const routes = [put.headers().location, "/api/s3/thumbnail/" + s3Key];
  await action(context, "addFileToCartItemAction", {
    id: "original",
    name: "test.jpg",
    size: bytes.length,
    s3Key,
    hasThumbnail: false,
  });
  await action(context, "savePiecesAction", 4);

  await page.goto("/sk/auth?" + new URLSearchParams({ redirect: path }));
  assert.equal(await page.locator("main button").count(), 1);
  await page.locator("main input[type=email]").fill(customer);
  await page.locator("main button[type=submit]").click();
  await page.locator("input[name=token]").waitFor();
  await page.getByRole("link", { name: "Späť" }).click();
  await page.locator("main input[type=email]").waitFor();
  assert.equal((await context.request.get(routes[0])).status(), 200);
  await page.locator("main button[type=submit]").click();
  const code = page.locator("input[name=token]");
  await code.fill("00000000");
  await page.locator("main button[type=submit]").click();
  await page.locator('main [role="alert"]').waitFor();
  assert.equal((await context.request.get(routes[0])).status(), 200);
  await code.fill(lastCode(shop.mail));
  await page.locator("main button[type=submit]").click();
  await page.waitForURL(shop.origin + path);

  const cart = await shop.account();
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0].files.pieces, 4);
  assert.equal(cart.items[0].files.items[0].s3Key, s3Key);
  const session = await (await context.request.get("/api/auth/session")).json();
  assert.equal(session.user.verified, true);
  assert.ok(!("sessionToken" in session) && !("cart" in session.user));
  assert.equal(
    await shop.db
      .prepare('SELECT id FROM "guest-cart" WHERE id=?')
      .bind(cookie.value)
      .first(),
    null,
  );

  const other = await shop.visit("/en/auth");
  await other.context.addCookies([cookie]);
  await other.context.request.get("/en/order");
  for (const route of routes) {
    assert.equal((await other.context.request.get(route)).status(), 404);
    assert.equal((await context.request.get(route)).status(), 200);
  }
  assert.equal(
    (await other.context.request.put(url, { data: bytes })).status(),
    404,
  );
  await (
    await verify(shop, other.context, "other@example.invalid")
  )();
  for (const route of routes)
    assert.equal((await other.context.request.get(route)).status(), 404);

  const next = await shop.visit("/en/auth");
  const callback = await verify(shop, next.context);
  await callback();
  await callback();
  for (const route of routes)
    assert.equal((await next.context.request.get(route)).status(), 200);
  await action(next.context, "savePiecesAction", 7);
  const resumed = await shop.account();
  assert.equal(resumed.items.length, 1);
  assert.equal(resumed.items[0].files.pieces, 7);
});

test("older and newer guest carts survive simultaneous verification and an account edit", async (t) => {
  const shop = await fixture(t);
  const { context } = await shop.visit();
  await (
    await verify(shop, context)
  )();
  await action(context, "savePiecesAction", 2);

  const callbacks = [];
  for (const [id, saved] of [
    ["older", "2010-01-01"],
    ["newer", "2099-01-01"],
  ]) {
    const guest = await shop.visit();
    const cookie = (await guest.context.cookies()).find(
      (c) => c.name === "cartId",
    );
    const line = {
      id,
      productId: "sample",
      size: { dimensions: [100, 150] },
      configuration: [{ id: "note", value: id }],
      files: { pieces: 1, items: [] },
    };
    await shop.db
      .prepare(
        "UPDATE \"guest-cart\" SET content=json_set(content,'$.saved',?,'$.items',json(?)) WHERE id=?",
      )
      .bind(saved, JSON.stringify([line]), cookie.value)
      .run();
    callbacks.push(await verify(shop, guest.context));
  }
  await Promise.all([
    action(context, "savePiecesAction", 6),
    ...callbacks.map((callback) => callback()),
  ]);
  const cart = await shop.account();
  assert.deepEqual(cart.items.map((x) => x.id).sort(), [
    "newer",
    "older",
    "print",
  ]);
  assert.equal(cart.items.find((x) => x.id === "print").files.pieces, 6);
  for (const item of cart.items.filter((x) => x.id !== "print")) {
    assert.deepEqual(item.configuration, [{ id: "note", value: item.id }]);
    assert.deepEqual(item.size.dimensions, [100, 150]);
  }
});
