import { onlyLogo } from "../tests/letter.mjs";
import { createHash, randomBytes } from "node:crypto";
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

async function fixture(t, options) {
  const shop = await startShop(options);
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
    page.setDefaultTimeout(15000);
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
  await page
    .locator("main form:has(input:not([type=hidden])) button[type=submit]")
    .click();
  await page.locator("input[name=token]").waitFor();
  await page.getByRole("link", { name: "Späť" }).click();
  await page.locator("main input[type=email]").waitFor();
  assert.equal((await context.request.get(routes[0])).status(), 200);
  await page
    .locator("main form:has(input:not([type=hidden])) button[type=submit]")
    .click();
  const code = page.locator("input[name=token]");
  await code.fill("00000000");
  await page
    .locator("main form:has(input:not([type=hidden])) button[type=submit]")
    .click();
  await page.locator('main [role="alert"]').waitFor();
  assert.equal((await context.request.get(routes[0])).status(), 200);
  await code.fill(lastCode(shop.mail));
  await page
    .locator("main form:has(input:not([type=hidden])) button[type=submit]")
    .click();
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
    ["older", new Date(Date.now() - 29 * 86400000).toISOString()],
    ["expired", new Date(Date.now() - 31 * 86400000).toISOString()],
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

test("sign-in replaces an expired saved bag without dropping its photo grace period", async (t) => {
  const shop = await fixture(t);
  const account = await shop.visit();
  await (
    await verify(shop, account.context)
  )();
  const saved = Date.now() - 91 * 86400000;
  const old = {
    id: crypto.randomUUID(),
    saved: new Date(saved).toISOString(),
    items: [{ id: "old", files: { items: [{ s3Key: "old-photo" }] } }],
  };
  await shop.db
    .prepare("UPDATE user SET cart=? WHERE email=?")
    .bind(JSON.stringify(old), customer)
    .run();
  const guest = await shop.visit();
  await action(guest.context, "savePiecesAction", 3);
  await (
    await verify(shop, guest.context)
  )();
  assert.deepEqual(
    (await shop.account()).items.map((x) => x.id),
    ["print"],
  );
  assert.equal(
    await shop.db
      .prepare("SELECT since FROM retentionLog WHERE key='grace:old-photo'")
      .first("since"),
    saved + 90 * 86400000,
  );
});

test("order links open once, reject the wrong account and preserve the receipt through code recovery", async (t) => {
  const shop = await fixture(t);
  const { db, origin, mail, mf } = shop;
  const { AUTH_SECRET } = await mf.getBindings();
  const order = async (email, reference, userId = null) => {
    const id = crypto.randomUUID();
    await db
      .prepare(
        'INSERT INTO "order" (id,reference,total,snapshot,email,userId) VALUES (?,?,1234,?,?,?)',
      )
      .bind(
        id,
        reference,
        JSON.stringify({
          locale: "sk",
          lines: [],
          checkout: { email, delivery: "courier", payment: "collection" },
          total: 1234,
          paymentFee: 0,
          deliveryFee: 0,
        }),
        email,
        userId,
      )
      .run();
    return id;
  };
  const makeLink = async (id, expires = Date.now() + 60000) => {
    const key = randomBytes(32).toString("base64url");
    const token = createHash("sha256")
      .update("sk." + id + "." + key + AUTH_SECRET)
      .digest("hex");
    await db
      .prepare(
        "INSERT INTO verificationToken (identifier,token,expires) VALUES (?,?,?)",
      )
      .bind(customer, token, expires)
      .run();
    return "/sk/auth?order=" + id + "#" + key;
  };
  const first = await order(customer, "000001");
  const second = await order(customer, "000002");
  const wrong = await order("other@example.invalid", "000003");
  const link = await makeLink(second);

  const other = await shop.visit("/en/auth");
  const wrongAccount = await verify(
    shop,
    other.context,
    "other@example.invalid",
  );
  await wrongAccount();
  await other.page.goto(link);
  await other.page.locator('main [role="alert"]').waitFor();
  assert.equal(
    (await (await other.context.request.get("/api/auth/session")).json()).user
      .email,
    "other@example.invalid",
  );

  const { page, context } = await shop.visit("/en/auth");
  const receipt = origin + "/sk/potvrdenie/" + second;
  const received = page.waitForResponse((r) =>
    r.url().endsWith("/api/order-access"),
  );
  await page.goto(link);
  assert.equal((await received).status(), 204);
  await page.waitForURL(receipt);
  const session = await (await context.request.get("/api/auth/session")).json();
  assert.equal(session.user.email, customer);
  assert.equal(session.user.verified, true);

  const guest = await shop.visit();
  await action(guest.context, "savePiecesAction", 5);
  await guest.page.goto(await makeLink(first));
  const consent = guest.page.getByRole("button", {
    name: "Prihlásiť sa a uložiť fotografie",
  });
  await consent.waitFor();
  assert.equal(
    await (await guest.context.request.get("/api/auth/session")).json(),
    null,
  );
  await consent.click();
  await guest.page.waitForURL(origin + "/sk/potvrdenie/" + first);
  assert.equal((await shop.account()).items[0].files.pieces, 5);

  const signed = await order(customer, "000004", session.user.id);
  const fresh = await makeLink(signed);
  const expired = await makeLink(second, Date.now() - 1);
  const sessionCookie = async () =>
    (await context.cookies()).find((c) => c.name === "authjs.session-token")
      ?.value;
  const before = await sessionCookie();
  assert.ok(before);
  for (const [url, id, reference] of [
    [link, second, "000002"],
    [expired, second, "000002"],
    [fresh, signed, "000004"],
    [fresh.split("#")[0], signed, "000004"],
  ]) {
    await page.goto(url);
    await page.waitForURL(origin + "/sk/potvrdenie/" + id);
    await page
      .locator("main")
      .getByText(new RegExp(reference))
      .first()
      .waitFor();
    assert.ok((await sessionCookie()) === before);
  }
  await other.page.goto("/en/auth");
  await other.page.goto(expired);
  await other.page.locator('main [role="alert"]').waitFor();
  assert.doesNotMatch(
    await other.page.locator("main").innerText(),
    /000002|customer\+prints/,
  );

  for (const [locale, route] of [
    ["en", "receipt"],
    ["sk", "potvrdenie"],
  ]) {
    await page.goto(
      "/" + locale + "/auth?tab=orders&email=other%40example.invalid",
    );
    const receipts = page.locator(
      'main a[href^="/' + locale + "/" + route + '/"]',
    );
    await receipts.first().waitFor();
    const hrefs = await receipts.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href")),
    );
    assert.deepEqual(
      hrefs.sort(),
      [first, second, signed]
        .map((id) => "/" + locale + "/" + route + "/" + id)
        .sort(),
    );
    assert.ok(!hrefs.some((h) => h.includes(wrong)));
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  }
  await db
    .prepare("UPDATE user SET emailVerified=NULL WHERE id=?")
    .bind(session.user.id)
    .run();
  await page.reload();
  await page.getByText("Zatiaľ nemáte žiadne objednávky.").waitFor();
  assert.equal(
    await page.locator('main a[href^="/sk/potvrdenie/"]').count(),
    0,
  );

  await page.goto(link);
  await page.locator('main [role="alert"]').waitFor();

  const recovery = await shop.visit("/en/auth");
  const changed = (await makeLink(second)).replace(second, first);
  for (const stale of [link, fresh, link.split("#")[0], changed, expired]) {
    await recovery.page.goto(stale);
    await recovery.page.locator("main input[type=email]").waitFor();
    const target = new URL(recovery.page.url());
    assert.equal(target.hash, "");
    assert.equal(
      target.searchParams.get("redirect"),
      "/sk/potvrdenie/" + new URL(stale, origin).searchParams.get("order"),
    );
    const main = recovery.page.locator("main");
    assert.equal(await main.locator("h1").innerText(), "Otvoriť objednávku");
    assert.equal(await main.getByRole("alert").count(), 0);
    assert.doesNotMatch(await main.innerText(), /00000[124]|customer\+prints/);
    assert.equal(
      await (await recovery.context.request.get("/api/auth/session")).json(),
      null,
    );
  }
  await recovery.page.locator("main input[type=email]").fill(customer);
  await recovery.page
    .locator("main form:has(input:not([type=hidden])) button[type=submit]")
    .click();
  const code = recovery.page.locator("input[name=token]");
  await code.waitFor();
  await code.fill(lastCode(mail));
  await recovery.page
    .locator("main form:has(input:not([type=hidden])) button[type=submit]")
    .click();
  await recovery.page.waitForURL(receipt);
  await recovery.page
    .locator("main")
    .getByText(/000002/)
    .first()
    .waitFor();
});

for (const [locale, order, contact, empty, retry] of [
  [
    "sk",
    "/sk/objednavka",
    "/sk/kontakt",
    "Zatiaľ nemáte žiadne objednávky.",
    "Skúsiť znova",
  ],
  [
    "en",
    "/en/order",
    "/en/contact",
    "You haven’t placed an order yet.",
    "Try again",
  ],
]) {
  test(`${locale} empty history and bag follow availability and history errors can be retried`, async (t) => {
    const shop = await fixture(t);
    const { db } = shop;
    const { page, context } = await shop.visit(order);
    const main = page.locator("main");
    const file = main.locator('input[type="file"]');
    const history = "/" + locale + "/auth?tab=orders";
    const nothing = main.getByText(empty, { exact: true });
    const target = (path) => main.locator('a[href="' + path + '"]');
    const capture = async (name) => {
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (!process.env.IDENTITY_SHOTS) return;
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: process.env.IDENTITY_SHOTS + "/" + locale + "-" + name + ".png",
        animations: "disabled",
      });
    };
    await file.waitFor({ state: "attached" });
    // An empty bag is the photo picker, with nothing to click in between.
    await page.goto(order + "?bag=1");
    await file.waitFor({ state: "attached" });

    const signIn = await verify(shop, context);
    await signIn();
    await page.goto(history);
    await nothing.waitFor();
    await capture("first-order");
    await target(order).click();
    await file.waitFor({ state: "attached" });

    await db.prepare("UPDATE product SET status='draft'").run();
    await page.setViewportSize({ width: 320, height: 720 });
    await page.emulateMedia({ colorScheme: "dark" });
    for (const path of [history, order + "?bag=1", order]) {
      await page.goto(path);
      if (path === history) await nothing.waitFor();
      assert.equal(await target(order).count(), 0);
      assert.equal(await file.count(), 0);
      await target(contact).waitFor();
      if (path === history) await capture("closed");
      await target(contact).click();
      await page.waitForURL(contact);
      await main.locator('a[href="mailto:info@pixea.sk"]').waitFor();
      await main.locator('a[href="tel:+421917689801"]').waitFor();
    }

    const id = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO "order" (id,reference,email,status,snapshot,total)
       VALUES (?,'2604120874',?,'new','{',400)`,
      )
      .bind(id, customer)
      .run();
    await page.goto(history);
    const again = main.getByRole("button", { name: retry });
    await again.waitFor();
    assert.equal(await nothing.count(), 0);
    await db
      .prepare('UPDATE "order" SET snapshot=? WHERE id=?')
      .bind(JSON.stringify({ lines: [] }), id)
      .run();
    await again.click();
    await main.locator('a[href$="/' + id + '"]').waitFor();
    assert.equal(await nothing.count(), 0);
  });
}

test("history groups saved print sizes, keeps old orders and separates sets", async (t) => {
  const shop = await fixture(t);
  const { db } = shop;
  const { page, context } = await shop.visit("/sk/auth");
  const now = Date.now();
  const day = 86400000;
  const print = (quantity, dimensions) => ({
    quantity,
    perPhoto: true,
    item: {
      size: { dimensions },
      files: { items: [{ name: "private-example.jpg" }] },
    },
  });
  const calendar = {
    ...print(2, [210, 297]),
    name: { sk: "Kalendár", en: "Calendar" },
    perPhoto: false,
  };
  async function purchase(reference, total, lines, days, userId = null) {
    const id = crypto.randomUUID();
    await db
      .prepare(
        'INSERT INTO "order" (id,reference,email,userId,created,status,snapshot,total,photoExpires) VALUES (?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        id,
        reference,
        customer,
        userId,
        new Date(now - days * day).toISOString(),
        days ? "delivered" : "new",
        JSON.stringify({ lines }),
        total,
        days ? now + (63 - days) * day : null,
      )
      .run();
    return id;
  }
  const oldest = await purchase("2604120127", 1290, [print(3, [150, 210])], 89);
  const earlier = await purchase(
    "2604120856",
    2410,
    [print(12, [130, 180])],
    9,
  );
  const signIn = await verify(shop, context);
  await signIn();
  const userId = await db
    .prepare("SELECT id FROM user WHERE email=?")
    .bind(customer)
    .first("id");
  assert.ok(userId);
  const newest = await purchase(
    "2604120874",
    1870,
    [print(4, [100, 150]), print(3, [150, 100])],
    0,
    userId,
  );
  const rows = page.locator("main li a");
  const read = async (row) => (await row.innerText()).replace(/\s+/g, " ");
  async function open(locale, width, colorScheme = "light") {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/" + locale + "/auth?tab=orders");
    await rows.first().waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  async function capture(name) {
    if (!process.env.IDENTITY_SHOTS) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: process.env.IDENTITY_SHOTS + "/" + name + ".png",
      fullPage: name === "history-mixed",
      animations: "disabled",
    });
  }
  await open("sk", 390);
  assert.deepEqual(
    await rows.evaluateAll((links) =>
      links.map((a) => a.pathname.split("/").pop()),
    ),
    [newest, earlier, oldest],
  );
  assert.match(
    await read(rows.first()),
    /7 fotiek · 10 × 15 cm.*18,70 €.*#2604120874.*Prijatá$/,
  );
  assert.match(await read(rows.nth(1)), /12 fotiek · 13 × 18 cm.*Doručená$/);
  assert.match(
    await read(rows.last()),
    /3 fotky · 15 × 21 cm.*Doručená · Archivovaná$/,
  );
  assert.doesNotMatch(await page.content(), /private-example.jpg/);
  await capture("history-sk");
  await open("sk", 320, "dark");
  await capture("history-sk-dark");
  await open("en", 1280);
  assert.match(await read(rows.first()), /7 prints · 10 × 15 cm.*Received$/);
  assert.match(await read(rows.nth(1)), /Delivered$/);
  assert.match(await read(rows.last()), /Delivered · Archived$/);
  await capture("history-en");

  await db
    .prepare('UPDATE "order" SET photoHold=1 WHERE id=?')
    .bind(oldest)
    .run();
  await db
    .prepare('UPDATE "order" SET cancelledAt=? WHERE id=?')
    .bind(now, newest)
    .run();
  await purchase(
    "2604110001",
    1600,
    [print(1, [100, 150]), print(3, [130, 180])],
    96,
  );
  await purchase("2604110002", 4800, [calendar], 97);
  await purchase("2604110003", 5100, [calendar, print(1, [90, 130])], 98);
  await purchase("2604110004", 1200, [print(1, null)], 99);
  await open("en", 390);
  assert.match(await read(rows.first()), /Cancelled/);
  assert.match(await read(rows.nth(2)), /Delivered$/);
  assert.match(await read(rows.nth(3)), /4 prints · 2 sizes/);
  assert.match(await read(rows.nth(4)), /2 × Calendar · 21 × 29.7 cm/);
  assert.match(await read(rows.nth(5)), /1 print · 2 sets/);
  assert.match(await read(rows.last()), /^Order 2604110004/);
  await open("sk", 320);
  assert.match(await read(rows.nth(3)), /4 fotky · 2 rozmery/);
  assert.match(await read(rows.nth(4)), /2 × Kalendár · 21 × 29,7 cm/);
  assert.match(await read(rows.nth(5)), /1 fotka · 2 sady/);
  await capture("history-mixed");
});

test("code email, account edits and keyboard tabs work at phone width", async (t) => {
  const shop = await fixture(t);
  const { page, context } = await shop.visit("/en/auth");
  const main = page.locator("main");
  await main.locator("input[type=email]").fill(customer);
  await page.keyboard.press("Enter");
  await main.locator("input[name=token]").waitFor();

  const message = shop.mail.at(-1);
  const code = message.text.match(/[A-Z0-9]{4}-[A-Z0-9]{4}/)[0];
  assert.ok(!message.subject.includes(code));
  assert.equal(message.html.split(code).length, 2);
  onlyLogo(message);
  const letter = await context.newPage();
  await letter.setContent(message.html);
  await letter.getByText(code).waitFor();
  assert.ok(
    await letter.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (process.env.IDENTITY_SHOTS)
    await letter.screenshot({
      path: process.env.IDENTITY_SHOTS + "/en-code-email.png",
    });
  const background = () =>
    letter.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await background();
  await letter.emulateMedia({ colorScheme: "dark" });
  const canvas = await background();
  assert.notEqual(canvas, light);
  const card = letter.locator(".card");
  assert.notEqual(
    await card.evaluate((node) => getComputedStyle(node).backgroundColor),
    "rgb(255, 255, 255)",
  );
  assert.equal(await letter.locator(".logo-light").isVisible(), false);
  assert.equal(await letter.locator(".logo-dark").isVisible(), true);
  if (process.env.IDENTITY_SHOTS)
    await letter.screenshot({
      path: process.env.IDENTITY_SHOTS + "/en-code-email-dark.png",
    });
  await letter.close();

  await main.locator("input[name=token]").fill(code);
  await page.keyboard.press("Enter");
  const save = main.getByRole("button", { name: "Save changes" });
  await save.waitFor();
  assert.equal(await main.getByRole("alert").count(), 0);
  await main.locator("input[name=name]").fill("Alex Example");
  await main.locator("input[name=phone]").fill("+421 900 000 000");
  await main.locator("select[name=country]").selectOption("at");
  await main.getByRole("switch").click();
  await main.locator("input[name=company]").fill("Print Studio");
  await save.click();
  await page.getByText("Changes saved.", { exact: true }).waitFor();
  await page.reload();
  await main.getByRole("heading", { name: "Alex Example" }).waitFor();
  assert.equal(
    await main.locator("input[name=company]").inputValue(),
    "Print Studio",
  );
  await main.getByRole("switch").click();
  await save.click();
  await page.getByText("Changes saved.", { exact: true }).waitFor();
  await page.goto("/sk/auth");
  assert.equal(await main.locator("select[name=country]").inputValue(), "at");
  assert.ok(await main.locator("input[name=company]").isDisabled());
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.IDENTITY_SHOTS && width !== 320)
      await page.screenshot({
        path: process.env.IDENTITY_SHOTS + "/sk-profile-" + width + ".png",
        fullPage: true,
      });
  }
  await main.getByRole("tab", { name: "Môj účet" }).focus();
  await page.keyboard.press("ArrowLeft");
  await main.getByText("Zatiaľ nemáte žiadne objednávky.").waitFor();
});

test("reminders and offers start on, leave no consent and stay off after an opt-out", async (t) => {
  const shop = await fixture(t);
  const consents = async () =>
    (
      await shop.db
        .prepare(
          "SELECT state,reason FROM retentionLog WHERE key GLOB 'consent:*' ORDER BY since",
        )
        .all()
    ).results.map(({ state, reason }) => [state, JSON.parse(reason)]);
  const choice = (email) =>
    shop.db
      .prepare("SELECT reminderLocale FROM user WHERE email=?")
      .bind(email)
      .first("reminderLocale");
  const enter = async (email, locale = "sk") => {
    const { page } = await shop.visit(`/${locale}/auth`);
    const main = page.locator("main");
    await main
      .getByText(/posielame e-mailom pripomienky|We email reminders/)
      .waitFor();
    if (process.env.IDENTITY_SHOTS)
      await page.screenshot({
        path: `${process.env.IDENTITY_SHOTS}/login-${locale}.png`,
      });
    await main.locator("input[type=email]").fill(email);
    await page.keyboard.press("Enter");
    const code = main.locator("input[name=token]");
    await code.waitFor();
    assert.equal(await main.getByRole("checkbox").count(), 0);
    for (const [width, colorScheme] of [
      [320, "dark"],
      [1280, "light"],
      [390, "light"],
    ]) {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.IDENTITY_SHOTS)
        await page.screenshot({
          path: `${process.env.IDENTITY_SHOTS}/verify-${width}.png`,
        });
    }
    await code.fill(lastCode(shop.mail));
    await page.keyboard.press("Enter");
    await main.getByRole("tab", { name: /Môj účet|My account/ }).waitFor();
    const box = main.getByRole("checkbox", {
      name: /pripomienky a ponuky|reminders and offers/,
    });
    return { page, main, box };
  };

  // The default follows the language of the sign-up. It is not a consent.
  await enter("english@example.invalid", "en");
  assert.equal(await choice("english@example.invalid"), "en");
  const quiet = await enter("quiet@example.invalid");
  const { page, main, box } = quiet;
  assert.equal(await choice("quiet@example.invalid"), "sk");
  assert.deepEqual(await consents(), []);
  assert.equal(await box.isChecked(), true);

  const save = async ({ page, main }) => {
    await main.getByRole("button", { name: "Uložiť" }).click();
    const toast = page
      .locator(".toast-viewport li")
      .filter({ hasText: "Zmeny sme uložili." });
    await toast.waitFor();
    // Close it, so the next save can't be mistaken for this one.
    await toast.getByRole("button").click();
    await toast.waitFor({ state: "detached" });
  };
  await main.locator("input[name=name]").fill("Eva");
  await save(quiet);
  assert.equal(await choice("quiet@example.invalid"), "sk");
  await box.uncheck();
  await save(quiet);
  assert.equal(await choice("quiet@example.invalid"), null);
  assert.deepEqual(await consents(), []);
  // Signing in again must not switch them back on.
  const again = await enter("quiet@example.invalid");
  assert.equal(await again.box.isChecked(), false);
  assert.equal(await choice("quiet@example.invalid"), null);
  await box.check();
  await save(quiet);
  assert.equal(await choice("quiet@example.invalid"), "sk");
  // Switching it off right away works without reloading the page.
  await box.uncheck();
  await save(quiet);
  assert.equal(await choice("quiet@example.invalid"), null);
  const [[state, proof]] = await consents();
  assert.equal(state, "withdrawn");
  assert.match(proof.wording, /pripomienky a ponuky\n.*Viete to vypnúť/);
  assert.ok(proof.withdrawn >= proof.agreed);
  if (process.env.IDENTITY_SHOTS)
    await page.screenshot({
      path: process.env.IDENTITY_SHOTS + "/consent-account.png",
      fullPage: true,
    });

  const willing = await enter("willing@example.invalid");
  assert.equal(await choice("willing@example.invalid"), "sk");
  assert.equal(await willing.box.isChecked(), true);
  // An old tab still showing the tick must not undo an opt-out made by email.
  await shop.db
    .prepare("UPDATE user SET reminderLocale=NULL WHERE email=?")
    .bind("willing@example.invalid")
    .run();
  await willing.main.locator("input[name=name]").fill("Ján");
  await save(willing);
  assert.equal(await choice("willing@example.invalid"), null);
  assert.equal(await willing.box.isChecked(), false);
});

const line = (name) => ({
  id: name,
  productId: "sample",
  size: { dimensions: [100, 150] },
  configuration: [],
  files: {
    items: [
      {
        id: name,
        name,
        size: 12,
        s3Key: crypto.randomUUID(),
        hasThumbnail: false,
      },
    ],
  },
});

test("checkout asks for invalid contact and delivery details and skips foreign addresses", async (t) => {
  const shop = await fixture(t, { checkout: true });
  const { context, page } = await shop.visit();
  const saved = {
    id: crypto.randomUUID(),
    saved: new Date().toISOString(),
    items: [line("saved.jpg")],
  };
  const address = {
    country: "sk",
    street: "Testovacia 1",
    zip: "81",
    city: "Bratislava",
  };
  await shop.db
    .prepare(
      "INSERT INTO user(id,email,emailVerified,cart,phone,address) VALUES(?,?,?,?,?,?)",
    )
    .bind(
      crypto.randomUUID(),
      customer,
      Date.now(),
      JSON.stringify(saved),
      "09",
      JSON.stringify(address),
    )
    .run();
  await (
    await verify(shop, context)
  )();
  await page.goto("/en/order?bag=1");
  const input = (key) => page.locator("main input[name=" + key + "]:enabled");
  await input("phone").waitFor();
  assert.equal(await input("phone").inputValue(), "09");
  await page.locator("input[value=courier]").check();
  assert.equal(await input("zip").inputValue(), "81");
  assert.equal(await input("street").count(), 0);
  assert.equal(await input("city").count(), 0);
  await page.getByText("Bratislava", { exact: true }).waitFor();
  if (process.env.IDENTITY_SHOTS) {
    await page
      .locator("main legend")
      .filter({ hasText: /^Contact$/ })
      .evaluate((el) =>
        window.scrollBy(0, el.getBoundingClientRect().top - 98),
      );
    await page.screenshot({
      path: process.env.IDENTITY_SHOTS + "/en-partial.png",
      animations: "disabled",
    });
  }
  await input("phone").fill("+421 900 000 111");
  await input("zip").fill("811 01");
  assert.equal(await input("zip").inputValue(), "811 01");
  await page.getByRole("button", { name: "Edit address" }).click();
  assert.equal(await input("street").inputValue(), "Testovacia 1");
  assert.equal(await input("zip").inputValue(), "811 01");
  await shop.db
    .prepare("UPDATE user SET address=? WHERE email=?")
    .bind(
      JSON.stringify({
        ...address,
        city: "Praha",
        country: "cz",
        zip: "110 00",
      }),
      customer,
    )
    .run();
  const fresh = await context.newPage();
  await fresh.goto("/en/order?bag=1");
  await fresh.locator("input[value=courier]").check();
  assert.equal(await fresh.locator("input[name=street]").inputValue(), "");
  assert.equal(await fresh.locator("input[name=city]").inputValue(), "");
});

for (const [bag, remove] of [
  ["/en/order?bag=1", "Remove item"],
  ["/sk/objednavka?bag=1", "Odstrániť položku"],
]) {
  test(
    bag + " keeps delivery edits when signing in and removing the first print",
    async (t) => {
      const shop = await fixture(t, { checkout: true });
      const saved = {
        id: crypto.randomUUID(),
        saved: new Date().toISOString(),
        items: [line("saved.jpg")],
      };
      const sk = bag.startsWith("/sk");
      const address = {
        street: "Testovacia 1",
        additional: sk ? "2B" : "9",
        zip: "811 01",
        city: "Bratislava",
        country: "sk",
      };
      await shop.db
        .prepare(
          "INSERT INTO user(id,email,emailVerified,cart,phone,address) VALUES(?,?,?,?,?,?)",
        )
        .bind(
          crypto.randomUUID(),
          customer,
          Date.now(),
          JSON.stringify(saved),
          sk ? "+421 900 000 111" : "+421 900 000 222",
          JSON.stringify(address),
        )
        .run();

      const { context, page } = await shop.visit(bag);
      const cookie = (await context.cookies()).find((c) => c.name === "cartId");
      await shop.db
        .prepare(
          `UPDATE "guest-cart" SET content=json_set(content,'$.items',json(?)) WHERE id=?`,
        )
        .bind(JSON.stringify([line("guest.jpg")]), cookie.value)
        .run();
      await page.reload();
      const field = (name) => page.locator("main input[name=" + name + "]");
      await page.locator("input[value=courier]").check();
      if (!sk) {
        await field("phone").fill("+421 900 000 111");
        await field("street").fill("Testovacia 1");
        await field("additional").fill("2B");
      }
      await page.locator("input[value=collection]").check();
      await (
        await verify(shop, context)
      )();
      await page.reload();
      await page.getByText("saved.jpg").waitFor({ state: "attached" });
      const form = page.locator("main form:has(input[name=delivery])");
      const checkContact = async () => {
        await form.getByText(customer, { exact: true }).waitFor();
        await form.getByText("+421 900 000 111").waitFor();
        assert.equal(await field("email").count(), 0);
      };
      const checkAddress = async () => {
        await form.getByText("Testovacia 1, 2B").waitFor();
        await form.getByText("811 01 Bratislava").waitFor();
      };
      await checkContact();
      await checkAddress();
      const guest = page
        .locator("main section")
        .filter({ hasText: "guest.jpg", hasNotText: "saved.jpg" });
      await guest.getByRole("button", { name: remove }).click();
      const dialog = page.getByRole("alertdialog");
      const button = dialog.getByRole("button", {
        name: bag.startsWith("/sk") ? "Odstrániť" : "Remove",
        exact: true,
      });
      const interrupt = (route) =>
        route.request().headers()["next-action"]
          ? route.abort()
          : route.fallback();
      await page.route("**/*", interrupt);
      await button.click();
      await dialog.getByRole("alert").waitFor();
      if (process.env.IDENTITY_SHOTS) {
        const locale = bag.startsWith("/sk") ? "sk" : "en";
        await page.screenshot({
          path: `${process.env.IDENTITY_SHOTS}/${locale}-remove-retry.png`,
          animations: "disabled",
          fullPage: false,
        });
      }
      assert.equal((await shop.account()).items.length, 2);
      await page.unroute("**/*", interrupt);
      await button.click();
      await guest.waitFor({ state: "detached" });
      const notice = bag.startsWith("/sk")
        ? "Položka bola odstránená."
        : "Item removed.";
      await page.getByText(notice, { exact: true }).waitFor();
      await checkContact();
      await checkAddress();
      assert.ok(await page.locator("input[value=collection]").isChecked());
      await page.reload();
      await checkContact();
      await checkAddress();
      await form
        .getByRole("button", { name: sk ? "Upraviť adresu" : "Edit address" })
        .click();
      assert.equal(await field("additional").inputValue(), "2B");
      await form
        .getByRole("button", {
          name: sk ? "Upraviť kontakt" : "Edit contact details",
        })
        .click();
      await field("phone").fill("123");
      await page
        .locator("main form:has(input[name=phone]) button[type=submit]")
        .click();
      await page.locator("main input[name=phone][aria-invalid=true]").waitFor();
      assert.ok(
        await field("phone").evaluate(
          (input) => input === document.activeElement,
        ),
      );
      assert.equal(await field("additional").inputValue(), "2B");
      await field("phone").fill("+421 900 000 111");
      assert.equal(
        await page.locator("main input[name=phone][aria-invalid=true]").count(),
        0,
      );

      await page.evaluate(() => {
        const draft = JSON.parse(sessionStorage.getItem("pixea.checkout"));
        draft.values.delivery = "pickup";
        draft.values.point = "Z001";
        draft.bankRevision = "old";
        sessionStorage.setItem("pixea.checkout", JSON.stringify(draft));
      });
      await page.reload();
      await checkContact();
      assert.ok(await page.locator("input[value=zbox]").isChecked());
      assert.equal(await page.locator("select[name=point]").inputValue(), "");
      assert.ok(await page.locator("input[value=transfer]").isChecked());
      await page.locator("input[value=courier]").check();
      await checkAddress();

      await context.clearCookies();
      await page.reload();
      const next = (await context.cookies()).find((c) => c.name === "cartId");
      await shop.db
        .prepare(
          `UPDATE "guest-cart" SET content=json_set(content,'$.items',json(?)) WHERE id=?`,
        )
        .bind(JSON.stringify([line("saved.jpg")]), next.value)
        .run();
      await page.reload();
      await page.locator("main input[name=phone]:enabled").waitFor();
      assert.equal(await field("phone").inputValue(), "");
      assert.equal(await field("email").inputValue(), "");
    },
  );
}

test("account controls keep their size and profile labels follow validation", async (t) => {
  const shop = await fixture(t);
  const { page, context } = await shop.visit("/sk/auth");
  await page.setViewportSize({ width: 1360, height: 900 });
  const guest = page.locator('header a[aria-label="Prihlásiť sa"]:visible');
  assert.equal((await guest.innerText()).trim(), "Prihlásiť sa");
  await (
    await verify(shop, context)
  )();
  await page.reload();
  const account = page.locator('header button[data-signed-in="true"]:visible');
  assert.match(await account.innerText(), /Účet/);
  assert.equal(await account.getAttribute("aria-expanded"), "false");
  await account.click();
  assert.equal(await account.getAttribute("aria-expanded"), "true");
  await page.getByRole("menuitem").first().waitFor();
  await page.getByText("Prihlásený").waitFor();
  await page.keyboard.press("Escape");

  for (const [locale, optional] of [
    ["sk", "(nepovinné)"],
    ["en", "(optional)"],
  ]) {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/" + locale + "/auth?tab=account");
    await page.getByRole("switch").click();
    await page.locator("input[name=company]").waitFor();
    const flags = await page.locator("main label").evaluateAll((nodes) =>
      nodes
        // A switch or a button is no field to fill in.
        .filter((label) => label.control?.name)
        .map((label) => {
          const mark = label.querySelector("[data-status]");
          return [
            label.control.name,
            label.control.required,
            mark ? mark.offsetWidth : 0,
            mark ? getComputedStyle(mark, "::after").content : "",
          ];
        }),
    );
    assert.equal(flags.length, 12);
    assert.ok(flags.some(([name]) => name === "reminders"));
    for (const [name, mandatory, width, text] of flags) {
      assert.equal(mandatory, name === "name");
      if (mandatory) {
        assert.equal(width, 0);
        assert.equal(text, "");
      } else {
        assert.ok(width > 0);
        assert.equal(text, JSON.stringify(optional));
      }
    }
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
});

test("the account's role sits beside the name in the menus and on the account page", async (t) => {
  const shop = await fixture(t);
  const { page, context } = await shop.visit("/sk/auth");
  await (
    await verify(shop, context)
  )();
  const name = "Alžbeta Kováčová-Hviezdoslavová " + "Dlhomenná".repeat(5);
  const { id } = await shop.db
    .prepare("UPDATE user SET name=? WHERE email=? RETURNING id")
    .bind(name, customer)
    .first();
  // A long name continues on the next line, whole and inside its box.
  const fits = async (box, item) => {
    const [outer, inner] = [await box.boundingBox(), await item.boundingBox()];
    assert.ok(inner.x >= outer.x);
    assert.ok(inner.x + inner.width <= outer.x + outer.width);
    assert.ok(
      await item.evaluate(
        (node) => getComputedStyle(node).textOverflow !== "ellipsis",
      ),
    );
  };
  for (const [role, sk, en] of [
    ["customer", "Zákazník", "Customer"],
    ["photographer", "Fotograf", "Photographer"],
    ["admin", "Admin", "Admin"],
  ]) {
    if (role === "photographer")
      await shop.db
        .prepare("INSERT INTO photographer (userId,enabled) VALUES (?,1)")
        .bind(id)
        .run();
    if (role !== "customer")
      await shop.db
        .prepare("UPDATE user SET roles=? WHERE id=?")
        .bind(
          JSON.stringify(
            role === "admin"
              ? ["customer", "photographer", "admin"]
              : ["customer", "photographer"],
          ),
          id,
        )
        .run();
    if (role === "admin")
      await shop.db
        .prepare("UPDATE user SET role='admin' WHERE id=?")
        .bind(id)
        .run();
    for (const [locale, label] of [
      ["sk", sk],
      ["en", en],
    ]) {
      const shot = async (name) => {
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        if (process.env.IDENTITY_SHOTS)
          await page.screenshot({
            path: `${process.env.IDENTITY_SHOTS}/role-${role}-${locale}-${name}.png`,
          });
      };
      await page.setViewportSize({ width: 1280, height: 844 });
      await page.goto(`/${locale}/auth`);
      await page.locator("main h1").getByText(label, { exact: true }).waitFor();
      await page
        .locator('header button[data-signed-in="true"]:visible')
        .click();
      const menu = page.getByRole("menu");
      const badge = menu.getByText(label, { exact: true });
      await badge.waitFor();
      await fits(menu, badge);
      await fits(menu, menu.getByText(name, { exact: true }));
      await shot("desktop");
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 320, height: 844 });
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByText(label, { exact: true }).waitFor();
      // The sheet slides in.
      await sheet.evaluate((node) =>
        Promise.all(node.getAnimations().map(({ finished }) => finished)),
      );
      await fits(sheet, sheet.getByText(label, { exact: true }));
      await fits(sheet, sheet.getByText(name, { exact: true }));
      await shot("phone");
    }
  }
});
