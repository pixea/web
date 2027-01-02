import { generateKeyPairSync } from "node:crypto";
import assert from "node:assert/strict";
import { test } from "node:test";
import { SignJWT } from "jose";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

const client = "9876543210-test.apps.googleusercontent.com";
const email = "jana@atelier.example";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const key = {
  ...publicKey.export({ format: "jwk" }),
  kid: "fixture",
  alg: "RS256",
};
const sdk = "https://accounts.google.com/gsi/client";
const claims = {
  email,
  email_verified: true,
  hd: "atelier.example",
  sub: "customer",
  iss: "https://accounts.google.com",
  aud: client,
};

async function shot(page, name) {
  if (!process.env.IDENTITY_SHOTS) return;
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: process.env.IDENTITY_SHOTS + "/" + name + ".png",
    animations: "disabled",
  });
}

async function confirmCode(shop, page) {
  const field = page.locator("input[name=token]");
  const code = shop.mail.at(-1).text.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)[0];
  await field.fill(code.replace("-", ""));
  await field.press("Enter");
}

async function fixture(t) {
  const shop = await startShop({ google: { client, key } });
  t.after(shop.close);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());

  async function visit(locale = "sk", target, blocked = false) {
    const page = await browser.newPage({
      baseURL: shop.origin,
      hasTouch: locale === "sk",
      viewport:
        locale === "sk"
          ? { width: 390, height: 844 }
          : { width: 1280, height: 850 },
    });
    page.setDefaultTimeout(9000);
    const context = page.context();
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === shop.origin) return route.continue();
      if (!blocked && url.href.startsWith(sdk))
        return route.fulfill({
          contentType: "application/javascript",
          body: `window.google={accounts:{id:{
          initialize(options){this.options=options},
          renderButton(node,options){
            const button=document.createElement("button");
            button.textContent="Google";
            button.lang=options.locale;
            button.style.width=options.width+"px";
            button.style.height="40px";
            button.dataset.theme=options.theme;
            button.dataset.logo=options.logo_alignment;
            button.onclick=async()=>{
              const credential=await window.issue(this.options.nonce,this.options.client_id);
              if (credential) this.options.callback({credential});
            };
            node.append(button);
          }
        }}}`,
        });
      return route.abort();
    });
    let outcome;
    let last;
    let issued;
    await page.exposeFunction("issue", async (nonce, id) => {
      assert.equal(id, client);
      issued.resolve();
      if (outcome === "cancel") return;
      if (outcome === "replay") return last;
      if (outcome === "invalid") return "invalid";
      const token = new SignJWT({
        ...claims,
        nonce,
        ...(typeof outcome === "object" && outcome),
      }).setProtectedHeader({ alg: "RS256", kid: "fixture" });
      const signingKey =
        outcome === "wrong key"
          ? generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey
          : privateKey;
      last = await token
        .setIssuedAt()
        .setExpirationTime(outcome === "expired" ? "1 minute ago" : "2m")
        .sign(signingKey);
      return last;
    });
    const path =
      target ??
      (locale === "sk" ? "/sk/objednavka/polozka/" : "/en/order/item/") +
        "print?productId=sample&from=bag";
    const auth =
      "/" + locale + "/auth?" + new URLSearchParams({ redirect: path });
    if (path.includes("/print?")) await page.goto(path);
    await page.goto(auth);
    const button = page.getByRole("button", { name: "Google", exact: true });
    const attempt = async (result = {}) => {
      outcome = result;
      issued = Promise.withResolvers();
      await button.click();
      await issued.promise;
    };
    const session = async () =>
      (await (await context.request.get("/api/auth/session")).json())?.user;
    return { page, context, session, path, auth, button, attempt };
  }
  return { ...shop, visit };
}

for (const locale of ["sk", "en"]) {
  test(
    locale +
      " · cancel, retry and resume a print with guest and account photos once",
    async (t) => {
      const shop = await fixture(t);
      const { page, context, session, path, button, attempt } =
        await shop.visit(locale);
      const cartId = (await context.cookies()).find(
        (c) => c.name === "cartId",
      ).value;
      const line = (id) => ({
        id,
        productId: "sample",
        size: { dimensions: [100, 150] },
        files: { pieces: 2, items: [] },
      });
      const saved = new Date().toISOString();
      await shop.db
        .prepare(
          `UPDATE "guest-cart" SET content=json_set(content,'$.items',json(?)) WHERE id=?`,
        )
        .bind(JSON.stringify([line("print")]), cartId)
        .run();
      await shop.db
        .prepare(
          "INSERT INTO user(id,email,emailVerified,cart) VALUES('shopper',?,?,?)",
        )
        .bind(
          email,
          Date.now(),
          JSON.stringify({
            id: crypto.randomUUID(),
            saved,
            items: [line("saved")],
          }),
        )
        .run();
      await shop.db
        .prepare(
          "INSERT INTO account(userId,provider,providerAccountId,type) VALUES('shopper','google','customer','oidc')",
        )
        .run();
      await button.waitFor();
      assert.equal(await button.getAttribute("lang"), locale);
      const send = await page
        .locator("main form button[type=submit]")
        .boundingBox();
      const divider = await page
        .getByText(locale === "sk" ? "alebo" : "or", { exact: true })
        .boundingBox();
      const google = await button.boundingBox();
      assert.ok(send.y + send.height <= divider.y);
      assert.ok(divider.y + divider.height <= google.y);
      assert.ok(Math.abs(google.width - send.width) <= 1);
      assert.equal(Math.round(google.height), send.height);
      assert.ok(
        Math.abs(google.x + google.width / 2 - (send.x + send.width / 2)) < 1,
      );
      assert.equal(await button.getAttribute("data-logo"), "center");
      assert.equal(
        await page.locator("main a[href]").first().getAttribute("href"),
        path,
      );
      await attempt("cancel");
      assert.ok(await page.locator("input[type=email]").isVisible());
      assert.equal(await session(), undefined);
      await attempt("invalid");
      const alert = page.locator("main [role=alert]");
      await alert.waitFor();
      assert.match(
        await alert.innerText(),
        locale === "sk" ? /nepodarilo/ : /didn’t work/,
      );
      assert.equal(await session(), undefined);
      await attempt();
      await page.waitForURL(shop.origin + path);
      const user = await session();
      assert.equal(user.id, "shopper");
      assert.equal(user.verified, true);
      assert.equal(shop.mail.length, 0);
      assert.equal(
        await shop.db
          .prepare('SELECT id FROM "guest-cart" WHERE id=?')
          .bind(cartId)
          .first(),
        null,
      );
      const cart = JSON.parse(
        await shop.db
          .prepare("SELECT cart FROM user WHERE id='shopper'")
          .first("cart"),
      );
      assert.deepEqual(cart.items.map((x) => x.id).sort(), ["print", "saved"]);
    },
  );
}

test("Google follows device and saved themes without losing the sign-in challenge", async (t) => {
  const shop = await fixture(t);
  const { page, context, button, attempt, session } = await shop.visit(
    "en",
    "/en/auth?tab=orders",
  );
  const check = async (theme) => {
    await page.locator(`main button[data-theme="${theme}"]`).waitFor();
    assert.equal(await button.count(), 1);
  };
  await check("outline");
  const challenge = async () =>
    (await context.cookies()).find((c) => c.name === "pixea-google")?.value;
  const before = await challenge();
  assert.ok(before);
  const emailField = page.locator("main input[type=email]");
  await emailField.fill(email);
  await page.emulateMedia({ colorScheme: "dark" });
  await check("outline_dark");
  await page.getByRole("radio", { name: "Light", exact: true }).press("Space");
  await check("outline");
  await page.getByRole("radio", { name: "Dark", exact: true }).press("Space");
  await check("outline_dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 320, height: 680 });
  await page.waitForFunction(
    () =>
      document.querySelector("main [data-theme]")?.getBoundingClientRect()
        .width <= 289,
  );
  await check("outline_dark");
  assert.equal(await emailField.inputValue(), email);
  assert.equal(await challenge(), before);
  await attempt();
  await page.waitForURL(shop.origin + "/en/auth?tab=orders");
  assert.ok((await session()).verified);
});

test("keyboard focus follows the embedded Google control", async (t) => {
  const shop = await fixture(t);
  const { page, button } = await shop.visit("sk", "/sk/auth?tab=orders");
  await button.evaluate((control) => {
    const iframe = document.createElement("iframe");
    iframe.srcdoc = "<button>Google</button>";
    control.replaceWith(iframe);
  });
  const google = page.frameLocator("main iframe").getByRole("button");
  await google.waitFor();
  await page.locator("main form button").focus();
  await page.keyboard.press("Tab");
  assert.ok(await google.evaluate((el) => el === document.activeElement));
  const frame = page.locator("main [aria-busy]:has(iframe)");
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("main [aria-busy]:has(iframe)"))
        .outlineStyle === "solid",
  );
  await page.keyboard.press("Shift+Tab");
  await page.locator("main form button:focus").waitFor();
  await page.locator("main [data-focused]").waitFor({ state: "detached" });
  assert.equal(
    await frame.evaluate((el) => getComputedStyle(el).outlineStyle),
    "none",
  );
});

test("existing email accounts require their own code once, then use Google on a second device", async (t) => {
  const shop = await fixture(t);
  await shop.db
    .prepare("INSERT INTO user(id,email) VALUES('first',?)")
    .bind(email)
    .run();
  const first = await shop.visit("sk");
  await first.attempt();
  const field = first.page.locator("input[name=token]");
  await field.waitFor();
  assert.match(await first.page.locator("main").innerText(), /Google/);
  await shot(first.page, "sk-google-code");
  assert.equal(await first.session(), undefined);
  const linked = () =>
    shop.db
      .prepare("SELECT userId FROM account WHERE provider='google'")
      .first("userId");
  assert.equal(await linked(), null);
  await confirmCode(shop, first.page);
  await first.page.waitForURL(shop.origin + first.path);
  assert.equal((await first.session()).id, "first");
  assert.equal(await linked(), "first");
  for (const [address, reference] of [
    [email, "PIX-1"],
    ["someone@example.invalid", "PIX-2"],
  ]) {
    await shop.db
      .prepare(
        'INSERT INTO "order" (id,reference,total,snapshot,email) VALUES (?,?,1234,?,?)',
      )
      .bind(crypto.randomUUID(), reference, "{}", address)
      .run();
  }
  const other = await shop.visit("en", "/en/auth?tab=orders");
  await other.attempt();
  await other.page.waitForURL(shop.origin + other.path);
  assert.equal((await other.session()).id, "first");
  const history = await other.page.locator("main").innerText();
  assert.match(history, /PIX-1/);
  assert.doesNotMatch(history, /PIX-2/);
  const checkout = await shop.visit("en", "/en/order?bag=1");
  await checkout.attempt();
  await checkout.page.waitForURL(shop.origin + checkout.path);
  assert.equal((await checkout.session()).id, "first");
  assert.equal(shop.mail.length, 1);
});

test("Google first, then an email code on a second device opens the same order history", async (t) => {
  const shop = await fixture(t);
  const target = "/sk/auth?tab=orders";
  const first = await shop.visit("sk", target);
  await shop.db
    .prepare(
      'INSERT INTO "order" (id,reference,total,snapshot,email) VALUES (?,?,1290,?,?)',
    )
    .bind(crypto.randomUUID(), "2026-0042", "{}", email)
    .run();
  await first.attempt();
  await first.page.waitForURL(shop.origin + target);
  const customer = await first.session();
  assert.ok(customer.verified);
  assert.equal(shop.mail.length, 0);
  await first.page.getByText(/2026-0042/).waitFor();
  await shot(first.page, "sk-orders-google");

  const second = await shop.visit("sk", target);
  const input = second.page.locator("input[type=email]");
  await input.fill(email.toUpperCase());
  await input.press("Enter");
  await second.page.locator("input[name=token]").waitFor();
  await shot(second.page, "sk-email-code");
  await confirmCode(shop, second.page);
  await second.page.waitForURL(shop.origin + target);
  await second.page.getByText(/2026-0042/).waitFor();
  assert.equal((await second.session()).id, customer.id);
  assert.equal(
    await shop.db.prepare("SELECT count(*) n FROM user").first("n"),
    1,
  );
  assert.equal(
    await shop.db.prepare("SELECT count(*) n FROM account").first("n"),
    1,
  );
  await shot(second.page, "sk-orders-email");
});

test("Google recovers the original English receipt from an old link", async (t) => {
  const shop = await fixture(t);
  const id = crypto.randomUUID();
  const receipt = "/en/receipt/" + id;
  const { page, button, attempt } = await shop.visit("en", receipt);
  await button.waitFor();
  await shop.db
    .prepare(
      'INSERT INTO "order" (id,reference,total,snapshot,email) VALUES (?,?,1290,?,?)',
    )
    .bind(
      id,
      "2026-0042",
      JSON.stringify({
        locale: "en",
        lines: [],
        checkout: { email, delivery: "courier", payment: "collection" },
        total: 1290,
        paymentFee: 0,
        deliveryFee: 0,
      }),
      email,
    )
    .run();
  await page.goto("/en/auth?order=" + id);
  await page
    .getByRole("heading", { name: "Open your order", exact: true })
    .waitFor();
  assert.equal(await page.locator("main [role=alert]").count(), 0);
  assert.equal(new URL(page.url()).searchParams.get("redirect"), receipt);
  await attempt();
  await page.waitForURL(shop.origin + receipt);
  await page
    .locator("main")
    .getByText(/2026-0042/)
    .first()
    .waitFor();
  assert.equal(shop.mail.length, 0);
});

async function enrollAdmin(shop, visit) {
  const { TOTP } = await import("otpauth");
  assert.deepEqual((await visit.session()).roles, []);
  const post = async (data) =>
    (
      await visit.context.request.post("/api/mfa", {
        data,
        headers: { Origin: shop.origin },
      })
    ).json();
  const setup = { method: "totp", add: true };
  const { secret } = await post({ ...setup, action: "begin" });
  assert.ok(secret);
  const proof = await post({
    ...setup,
    action: "finish",
    code: new TOTP({ secret }).generate(),
  });
  assert.equal(proof.ok, true);
  return proof.backup[0];
}

test("verified admins link Google only after email and MFA, then verify on another device", async (t) => {
  const shop = await fixture(t);
  await shop.db
    .prepare(
      "INSERT INTO user(id,email,roles,emailVerified) VALUES('staff',?,json_array('customer','admin'),?)",
    )
    .bind(email, Date.now())
    .run();
  const first = await shop.visit("sk");
  await first.attempt();
  await first.page.locator("input[name=token]").waitFor();
  assert.equal(await first.session(), undefined);
  assert.equal(
    await shop.db.prepare("SELECT count(*) n FROM account").first("n"),
    0,
  );
  await confirmCode(shop, first.page);
  await first.page.waitForURL(shop.origin + first.path);
  assert.equal(
    await shop.db.prepare("SELECT count(*) n FROM account").first("n"),
    0,
  );
  const code = await enrollAdmin(shop, first);
  assert.equal((await first.session()).id, "staff");

  const other = await shop.visit("en");
  await other.attempt();
  await other.page.waitForURL(shop.origin + other.path);
  assert.deepEqual((await other.session()).roles, []);
  const verified = await other.context.request.post("/api/mfa", {
    headers: { Origin: shop.origin },
    data: { action: "finish", method: "recovery", code },
  });
  assert.equal((await verified.json()).ok, true);
  const user = await other.session();
  assert.equal(user.id, "staff");
  assert.deepEqual(user.roles, ["customer", "admin"]);
  assert.equal(shop.mail.length, 1);
});

test("a promoted Gmail customer keeps the same Google login", async (t) => {
  const shop = await fixture(t);
  const gmail = { email: "fixture+staff@gmail.com", hd: undefined };
  const first = await shop.visit("en");
  await first.attempt(gmail);
  await first.page.waitForURL(shop.origin + first.path);
  const customer = await first.session();
  assert.deepEqual(customer.roles, ["customer"]);
  await shop.db
    .prepare("UPDATE user SET roles=json_array('customer','admin') WHERE id=?")
    .bind(customer.id)
    .run();

  const other = await shop.visit("sk");
  await other.attempt(gmail);
  await other.page.waitForURL(shop.origin + other.path);
  await enrollAdmin(shop, other);
  const admin = await other.session();
  assert.equal(admin.id, customer.id);
  assert.deepEqual(admin.roles, ["customer", "admin"]);
  assert.equal(shop.mail.length, 0);
});

test("reject forged or mismatched identities, unverified admins and changed links", async (t) => {
  const shop = await fixture(t);
  const { page, session, attempt, button } = await shop.visit(
    "en",
    "/en/auth?tab=orders",
  );
  await shop.db
    .prepare(
      "INSERT INTO user(id,email,roles) VALUES('staff','staff@example.invalid',json_array('customer','admin'))",
    )
    .run();
  await shop.db
    .prepare(
      "INSERT INTO user(id,email) VALUES('taken','other@example.invalid')",
    )
    .run();
  await shop.db
    .prepare(
      "INSERT INTO account(userId,provider,providerAccountId,type) VALUES('taken','google','other','oidc')",
    )
    .run();
  for (const invalid of [
    "wrong key",
    "expired",
    { email_verified: false },
    { hd: undefined },
    { nonce: "wrong" },
    { aud: "other" },
    { azp: "wrong" },
    { iss: "other" },
    { email: "staff@example.invalid" },
    { email: "other@example.invalid" },
    { sub: "other" },
  ]) {
    const old = await button.elementHandle();
    await attempt(invalid);
    await old.waitForElementState("hidden");
    await page.locator("main [role=alert]").waitFor();
    assert.equal(await session(), undefined);
  }
  assert.equal(shop.mail.length, 0);
  assert.equal(
    await shop.db.prepare("SELECT count(*) n FROM user").first("n"),
    2,
  );
  assert.equal(
    await shop.db.prepare("SELECT count(*) n FROM session").first("n"),
    0,
  );
});

test("new customers get one verified account without external redirects, retained tokens or replay", async (t) => {
  const shop = await fixture(t);
  const { page, session, attempt, auth, button, context } = await shop.visit(
    "en",
    "https://other.invalid/",
  );
  await button.waitFor();
  const challenge = (await context.cookies()).find(
    (c) => c.name === "pixea-google",
  );
  assert.ok(challenge?.httpOnly);
  await attempt({ hd: undefined, email: "fixture+pixea@gmail.com" });
  await page.waitForURL(shop.origin + "/en/auth");
  const user = await session();
  assert.ok(user.verified);
  assert.deepEqual(user.roles, ["customer"]);
  assert.equal(
    await shop.db
      .prepare("SELECT reminderLocale FROM user WHERE id=?")
      .bind(user.id)
      .first("reminderLocale"),
    "en",
  );
  const account = await shop.db
    .prepare("SELECT * FROM account WHERE userId=?")
    .bind(user.id)
    .first();
  assert.equal(account.providerAccountId, "customer");
  for (const field of ["access_token", "refresh_token", "id_token"])
    assert.equal(account[field], null);
  await context.clearCookies();
  await page.goto(auth);
  await button.waitFor();
  await context.addCookies([challenge]);
  await attempt("replay");
  await page.locator("main [role=alert]").waitFor();
  assert.equal(await session(), undefined);
  assert.equal(
    await shop.db.prepare("SELECT count(*) n FROM session").first("n"),
    1,
  );
});

test("blocking Google leaves the email form and guest link usable without a separator", async (t) => {
  const shop = await fixture(t);
  const { page, path } = await shop.visit("sk", undefined, true);
  await page.waitForLoadState("networkidle");
  assert.equal(
    await page.getByText("alebo", { exact: true }).isVisible(),
    false,
  );
  assert.equal(
    await page.locator("main a[href]").first().getAttribute("href"),
    path,
  );
  const emailField = page.locator("input[type=email]");
  await emailField.fill(email);
  await emailField.press("Enter");
  await page.locator("input[name=token]").waitFor();
  assert.equal(shop.mail.length, 1);
});
