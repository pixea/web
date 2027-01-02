import { test } from "node:test";
import assert from "node:assert/strict";
import { TOTP } from "otpauth";
import { chromium } from "playwright";
import { startShop } from "./local.mjs";

async function fixture(t, admin = true) {
  const shop = await startShop({ catalog: false });
  t.after(shop.close);
  const { db, origin } = shop;
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified,roles) VALUES ('owner','owner@example.invalid',1,?)",
    )
    .bind(JSON.stringify(admin ? ["customer", "admin"] : ["customer"]))
    .run();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const login = async (age = 0) => {
    const token = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO session (sessionToken,userId,expires,signedInAt) VALUES (?,'owner',?,?)",
      )
      .bind(token, Date.now() + 3600000, Date.now() - age)
      .run();
    await context.addCookies([
      { name: "authjs.session-token", value: token, url: origin },
    ]);
    return token;
  };
  const post = async (data, source = origin) =>
    (
      await context.request.post("/api/mfa", {
        headers: { Origin: source },
        data,
      })
    ).json();
  const session = async () =>
    (await context.request.get("/api/auth/session")).json();
  return { ...shop, page, context, login, session, post };
}

test("admin setup, session rotation, TOTP replay, recovery, grants and removal guards", async (t) => {
  const { login, db, post, session } = await fixture(t);
  await login(700000);
  assert.equal((await post({ action: "status" })).error, "expired");
  const original = await login();
  assert.equal((await session()).mfaPending, true);
  assert.deepEqual((await session()).user, {
    id: "",
    verified: false,
    roles: [],
  });
  assert.equal(
    (await post({ action: "status" }, "https://other.invalid")).error,
    "invalid",
  );
  const status = await post({ action: "status" });
  assert.ok(status.admin && !status.enrolled);
  const add = { add: true, method: "totp" };
  await post({ ...add, action: "begin" });
  await db.prepare("UPDATE mfaChallenge SET expires=0").run();
  assert.equal(
    (await post({ ...add, action: "finish", code: "123456" })).error,
    "challenge",
  );
  const { secret } = await post({ ...add, action: "begin" });
  assert.ok(secret);
  const stored = await db
    .prepare("SELECT value FROM mfaChallenge")
    .first("value");
  assert.ok(!stored.includes(secret));
  const otp = new TOTP({ secret });
  const code = otp.generate();
  await db
    .prepare(
      `INSERT INTO mcpGrant(id,server,origin,client,callback,challenge,principal,identity,created,expires)
    VALUES ('old','admin','https://pixea.sk','app','app','proof','u:owner','digest',1,9999999999999)`,
    )
    .run();
  const result = await post({ ...add, action: "finish", code });
  assert.equal(result.ok, true, JSON.stringify(result.error));
  assert.equal(result.backup.length, 8);
  assert.deepEqual((await session()).user.roles, ["customer", "admin"]);
  assert.equal(
    await db.prepare("SELECT count(*) n FROM mcpGrant").first("n"),
    0,
  );
  assert.equal(
    await db.prepare("SELECT count(*) n FROM session").first("n"),
    1,
  );
  assert.equal(
    await db
      .prepare("SELECT 1 FROM session WHERE sessionToken=?")
      .bind(original)
      .first(),
    null,
  );
  const factor = await db.prepare("SELECT * FROM mfaFactor").first();
  assert.notEqual(factor.value, secret);
  assert.equal(
    (await post({ action: "remove", id: factor.id })).error,
    "invalid",
  );
  await login();
  assert.equal((await post({ ...add, action: "begin" })).error, "reauth");
  assert.equal(
    (await post({ action: "finish", method: "totp", code })).error,
    "invalid",
  );
  assert.equal((await session()).mfaPending, true);
  const recovery = {
    action: "finish",
    method: "recovery",
    code: result.backup[0],
  };
  assert.equal((await post(recovery)).ok, true);
  assert.equal((await post({ action: "status" })).remaining, 7);
  await login();
  assert.equal((await post(recovery)).error, "invalid");
  const next = otp.generate({ timestamp: Date.now() + 30000 });
  assert.equal(
    (await post({ action: "finish", method: "totp", code: next })).ok,
    true,
  );
  assert.equal((await session()).user.id, "owner");
  const updated = await post({ action: "codes" });
  assert.equal(updated.backup.length, 8);
  await login();
  assert.equal(
    (await post({ ...recovery, code: result.backup[1] })).error,
    "invalid",
  );
  for (let i = 0; i < 7; i++) await post(recovery);
  assert.equal(
    (await post({ ...recovery, code: updated.backup[0] })).error,
    "limited",
  );
});

test("mobile passkey enrollment and sign-in with user verification, then add a second factor", async (t) => {
  const { page, context, session, login, post } = await fixture(t);
  const client = await context.newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await login();
  await page.goto("/en/auth");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Add Passkey").click();
  await page.locator("main pre").waitFor();
  assert.equal((await session()).mfaMethod, "passkey");
  await page.locator("main input[type=checkbox]").check();
  await button("Continue").click();
  await button("Two-step verification").waitFor();
  await login();
  await page.goto("/en/auth?tab=account");
  await button("Passkey").click();
  await button("Two-step verification").click();
  assert.equal((await session()).user.id, "owner");
  await button("Add Authenticator app").click();
  await page.locator("canvas").first().waitFor();
  const secret = await page.locator("main code").textContent();
  await page.getByLabel("6-digit code").fill(new TOTP({ secret }).generate());
  await Promise.all([page.waitForEvent("load"), button("Verify").click()]);
  await button("Two-step verification").waitFor();
  const methods = (await post({ action: "status" })).factors;
  assert.equal(methods.length, 2);
  assert.deepEqual(
    methods.map((f) => f.kind),
    ["passkey", "totp"],
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await login();
  await page.goto("/sk/auth");
  await button("Overovacia aplikácia").waitFor();
  assert.equal((await session()).mfaPending, true);
});

test("a customer can opt into TOTP, then remove it after verification", async (t) => {
  const { login, session, post } = await fixture(t, false);
  await login();
  assert.equal((await session()).user.id, "owner");
  const add = { add: true, method: "totp" };
  const { secret } = await post({ ...add, action: "begin" });
  assert.ok(secret);
  const proof = await post({
    ...add,
    action: "finish",
    code: new TOTP({ secret }).generate(),
  });
  assert.equal(proof.ok, true);
  await login();
  assert.equal((await session()).mfaPending, true);
  assert.equal(
    (await post({ action: "remove", id: "totp:owner" })).error,
    "reauth",
  );
  assert.ok(
    (
      await post({
        action: "finish",
        method: "recovery",
        code: proof.backup[0],
      })
    ).ok,
  );
  assert.ok((await post({ action: "remove", id: "totp:owner" })).ok);
  assert.equal((await post({ action: "status" })).remaining, 0);
  await login();
  assert.equal((await session()).user.id, "owner");
});
