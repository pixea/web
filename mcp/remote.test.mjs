import {
  verifyOperations,
  verifyCoverage,
  remoteCoverage,
} from "./coverage.mjs";
import { createRequire } from "node:module";
import {
  activeUntil,
  exchangeDeadline,
  reviewAt,
} from "../src/mcp/lifetime.ts";
import { reads } from "../src/mcp/reads.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { options as studioOptions } from "../browser/studio-fixture.mjs";
import { startShop } from "../browser/local.mjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { machinePaths, machineRequest } from "./paths.mjs";

test("dev ingress drops browser credentials, persona and Next headers", async () => {
  assert.equal(machinePaths.length, new Set(machinePaths).size);
  assert(
    !machinePaths.some((p) => p.includes("*") || p.includes("connections")),
  );
  const r = new Request("https://dev.pixea.sk/mcp/admin", {
    headers: {
      cookie: "cartId=guest",
      "Next-Action": "bad",
      authorization: "Bearer abc",
    },
  });
  const result = await machineRequest(
    r,
    { PIXEA_ENVIRONMENT: "preview" },
    (req) => {
      assert(!req.headers.has("cookie"));
      assert(!req.headers.has("next-action"));
      assert.equal(req.headers.get("authorization"), "Bearer abc");
      return new Response("ok", { headers: { "set-cookie": "bad=1" } });
    },
  );
  assert(!result.headers.has("set-cookie"));
  assert.equal(
    (await machineRequest(r, { PIXEA_ENVIRONMENT: "production" })).status,
    404,
  );
});

// Exercise the script-free fallback as well as the automatic navigation.
async function clientReturn(response) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.match(
    response.headers.get("content-security-policy"),
    /form-action 'none'/,
  );
  const html = await response.text();
  const link = html.match(/<a href="([^"]+)" rel="noreferrer">/);
  assert(link);
  assert(html.includes('http-equiv="refresh" content="0;url=' + link[1] + '"'));
  return new URL(link[1].replaceAll("&amp;", "&"));
}

// Intercept every external hop, including redirects. A successful response
// from Pixea alone does not prove that the browser reached the client.
async function browserConsent(page, challenge, callback, decision) {
  const origin = new URL(challenge).origin;
  const finish = "https://client.example.invalid/complete";
  const cdp = await page.context().newCDPSession(page);
  const callbacks = [];
  cdp.on("Fetch.requestPaused", async ({ requestId, request }) => {
    const url = new URL(request.url);
    if (url.origin === origin)
      return cdp.send("Fetch.continueRequest", { requestId });
    if (url.origin + url.pathname === callback) {
      callbacks.push(request);
      return cdp.send("Fetch.fulfillRequest", {
        requestId,
        responseCode: 302,
        responseHeaders: [{ name: "Location", value: finish }],
      });
    }
    if (request.url === finish)
      return cdp.send("Fetch.fulfillRequest", {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "text/html" }],
        body: Buffer.from(
          '<link rel="icon" href="data:,"><h1>Connected app</h1>',
        ).toString("base64"),
      });
    return cdp.send("Fetch.failRequest", {
      requestId,
      errorReason: "BlockedByClient",
    });
  });
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await page.unroute("**/*");
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === "POST" && r.url() === challenge,
    ),
    page.waitForURL(finish),
    page.getByRole("button", { name: decision }).click(),
  ]);
  assert.equal(response.status(), 200);
  assert.equal(response.request().headers().origin, origin);
  assert(!response.request().headers().referer?.includes("?"));
  assert.equal(callbacks.length, 1);
  assert.equal(callbacks[0].method, "GET");
  assert.equal(callbacks[0].headers.Referer, undefined);
  // Leave the mock callback before detaching its request interceptor.
  await page.goto("about:blank");
  await cdp.send("Fetch.disable");
  await cdp.detach();
  await page.close();
  return new URL(callbacks[0].url);
}

const idleDays = { customer: 180, studio: 90, admin: 30 };
const reviewDays = { customer: 365, studio: 180, admin: 90 };
const day = 86400000;

for (const server of Object.keys(reviewDays)) {
  test(
    server + " refresh slides the idle deadline up to the original review date",
    () => {
      const created = Date.UTC(2026, 0, 1);
      const review = created + reviewDays[server] * day;
      for (const id of ["v2.offline.test", "v2.test"]) {
        const grant = { id, server, created, expires: created + 120000 };
        assert.equal(reviewAt(grant), review);
        assert.equal(
          exchangeDeadline(grant, created, true, true),
          created + idleDays[server] * day,
        );
        assert.equal(
          exchangeDeadline(grant, grant.expires, true, true),
          undefined,
        );
        let now = created;
        grant.expires = created + idleDays[server] * day;
        while (now < review) {
          assert.equal(
            exchangeDeadline(grant, grant.expires, false, true),
            undefined,
          );
          now = Math.min(review, now + (idleDays[server] - 1) * day);
          if (now === review) break;
          grant.expires = exchangeDeadline(grant, now, false, true);
          assert.equal(
            grant.expires,
            Math.min(review, now + idleDays[server] * day),
          );
        }
        assert.equal(grant.expires, review);
        // A token issued by a previous Worker can still carry a later idle timeout.
        grant.expires = review + day;
        assert.equal(activeUntil(grant), review);
        assert.equal(
          exchangeDeadline(grant, review - 1000, false, false),
          review,
        );
        assert.equal(exchangeDeadline(grant, review, false, false), undefined);
        assert.equal(
          exchangeDeadline(grant, review + 1, false, true),
          undefined,
        );
      }
    },
  );
}
test("a legacy authorization keeps its fixed term across refreshes", () => {
  const created = Date.UTC(2026, 0, 1);
  const grant = {
    id: "old",
    server: "customer",
    created,
    expires: created + 120000,
  };
  assert.equal(reviewAt(grant), undefined);
  assert.equal(
    exchangeDeadline(grant, created, true, false),
    created + 7 * day,
  );
  grant.expires = exchangeDeadline(grant, created, true, true);
  assert.equal(grant.expires, created + day);
  assert.equal(
    exchangeDeadline(grant, created + day - 1000, false, true),
    grant.expires,
  );
  assert.equal(exchangeDeadline(grant, created + day, false, true), undefined);
});
const digest = (token) =>
  createHash("sha256").update(token).digest("base64url");
async function checkLifetime(db, server, token) {
  assert.equal(token.expires_in, 900);
  const grant = await db
    .prepare("SELECT created, until, expires FROM mcpGrant WHERE access=?")
    .bind(digest(token.access_token))
    .first();
  assert.equal(grant.expires - grant.until, idleDays[server] * day - 900000);
  return grant;
}

const built = existsSync(".open-next/test-bundle/worker.js");

if (process.env.PIXEA_MCP_BROWSER === "1")
  assert(built, "Run npm run cf:check before the remote parity suite.");
test(
  "a production Worker without the private rollout binding keeps MCP disabled",
  { skip: !built },
  async (t) => {
    const { origin, close } = await startShop();
    t.after(close);
    assert.equal((await fetch(origin + "/en/order")).status, 200);
    for (const path of [...machinePaths, "/api/connections"]) {
      const method = path.includes(".well-known") ? "GET" : "POST";
      const response = await fetch(origin + path, {
        method,
        redirect: "manual",
        headers: { origin },
      });
      assert.equal(response.status, 404, path);
    }
    for (const path of [
      "/mcp/admin",
      "/mcp/customer",
      "/mcp/studio",
      "/api/connections",
    ]) {
      assert.equal(
        (await fetch(origin + path, { redirect: "manual" })).status,
        404,
        path,
      );
    }
  },
);

test(
  "remote Pixea OAuth, print workflow and interrupted approvals",
  { skip: !built },
  async (t) => {
    const original = readFileSync("public/family.jpg");
    const downloads = [];
    const brandRequests = [];
    const { db, origin, close, mf } = await startShop({
      interpret(input) {
        brandRequests.push(input);
        return { options: studioOptions };
      },
      pricingTests: true,
      checkout: true,
      corrections: true,
      attachment(request, Response) {
        const path = new URL(request.url).pathname;
        downloads.push(path);
        assert(!request.headers.has("authorization"));
        assert(!request.headers.has("cookie"));
        if (path === "/redirect")
          return new Response(null, {
            status: 302,
            headers: { location: "https://files.oaiusercontent.com/other" },
          });
        return new Response(original, {
          headers: {
            "content-type": "image/jpeg",
            "content-length": String(original.length),
          },
        });
      },
    });
    t.after(close);
    const tokens = {};
    for (const id of ["editor", "staff", "buyer"]) {
      const token = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO user(id,email,emailVerified,roles) VALUES(?,?,?,?)",
        )
        .bind(
          id,
          id + "@example.invalid",
          Date.now(),
          JSON.stringify(
            id === "staff"
              ? ["customer", "admin"]
              : id === "editor"
                ? ["customer", "photographer"]
                : ["customer"],
          ),
        )
        .run();
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
        )
        .bind(token, id, Date.now() + 3600000)
        .run();
      tokens[id] = "authjs.session-token=" + token;
    }
    await db.prepare("INSERT INTO photographer(userId) VALUES('editor')").run();
    let pageFor;
    if (process.env.PIXEA_MCP_BROWSER === "1") {
      const { chromium } = createRequire(
        new URL("../browser/package.json", import.meta.url),
      )("playwright");
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH,
      });
      t.after(() => browser.close());
      pageFor = async (id, path) => {
        const page = await browser.newPage({ baseURL: origin });
        page.setDefaultTimeout(15000);
        await page.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin
            ? route.continue()
            : route.abort(),
        );
        await page.context().addCookies([
          {
            name: "authjs.session-token",
            value: tokens[id].split("=")[1],
            url: origin,
          },
        ]);
        await page.goto(path);
        return page;
      };
    }
    const post = (path, body, cookie) =>
      fetch(path, {
        method: "POST",
        body,
        headers: { origin, ...(cookie && { cookie }) },
        redirect: "manual",
      });
    async function connect(server, id) {
      const [expectedName, expectedTitle] = {
        customer: ["pixea-customer", "Pixea Customer"],
        studio: ["pixea-studio", "Pixea Studio"],
        admin: ["pixea-admin", "Pixea Admin"],
      }[server];
      const base = origin + "/mcp/" + server;
      const denied = await fetch(base, { headers: { cookie: tokens.staff } });
      assert.equal(denied.status, 401, base);
      assert.doesNotMatch(
        denied.headers.get("www-authenticate"),
        /offline_access/,
      );
      const meta = await fetch(
        origin + "/.well-known/oauth-protected-resource/mcp/" + server,
      );
      assert.equal(meta.status, 200);
      const resource = await meta.json();
      assert.equal(resource.resource, base);
      assert.equal(resource.resource_name, expectedTitle);
      assert.deepEqual(resource.scopes_supported, ["pixea." + server]);
      const authData = await fetch(
        origin + "/.well-known/oauth-authorization-server/mcp/" + server,
      );
      assert.equal(authData.status, 200);
      const config = await authData.json();
      assert.equal(config.issuer, base);
      assert.deepEqual(config.scopes_supported, [
        "pixea." + server,
        "offline_access",
      ]);
      const alias = await fetch(
        base + "/.well-known/oauth-authorization-server",
      );
      assert.deepEqual(await alias.json(), config);
      assert.equal(
        config.authorization_endpoint,
        origin + "/api/connections?server=" + server,
      );
      for (const [key, suffix] of [
        ["registration_endpoint", "register"],
        ["token_endpoint", "token"],
        ["revocation_endpoint", "revoke"],
      ]) {
        assert.equal(config[key], base + "/" + suffix);
      }
      const register = async (...redirect_uris) =>
        fetch(config.registration_endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ redirect_uris }),
        });
      assert.equal((await register("https://wrong.invalid")).status, 400);
      const google = ["", "-sandbox", "-test"].flatMap((suffix) =>
        ["r", "a"].map(
          (mode) =>
            `https://oauth-redirect${suffix}.googleusercontent.com/${mode}/user_bound_custom-mcp-123-pixea_sk`,
        ),
      );
      const chat = "https://chatgpt.com/connector_platform_oauth_redirect";
      assert.equal((await register(...google, chat)).status, 400);
      assert.equal(
        (await register(...google.slice(1), "https://wrong.invalid")).status,
        400,
      );
      const callbacks = server === "admin" ? google : [chat];
      const redirect_uri = callbacks[0];
      const state = "test-state&next=one+two#end";
      const registered = await register(...callbacks);
      assert.equal(registered.status, 201);
      const { client_id } = await registered.json();
      assert(client_id);
      const code_verifier = randomBytes(32).toString("base64url");
      const code_challenge = createHash("sha256")
        .update(code_verifier)
        .digest("base64url");
      // Gemini currently requests only the audience. ChatGPT can opt in.
      const scope =
        "pixea." + server + (server === "admin" ? "" : " offline_access");
      const challenge =
        config.authorization_endpoint +
        "&" +
        new URLSearchParams({
          resource: base,
          response_type: "code",
          code_challenge,
          code_challenge_method: "S256",
          scope,
          state,
          client_id,
          redirect_uri,
        });
      if (server !== "customer")
        assert.equal(
          (await fetch(challenge, { headers: { cookie: tokens.buyer } }))
            .status,
          403,
        );
      const form = await fetch(challenge, { headers: { cookie: tokens[id] } });
      const consentHtml = await form.text();
      assert.equal(form.status, 200, consentHtml.slice(-400));
      assert.ok(consentHtml.includes("Connect " + expectedTitle + "?"));
      assert.match(consentHtml, /aria-label="Pixea"><span class="light"><svg/);
      assert.match(consentHtml, /DEV · TEST DATA/);
      assert.ok(consentHtml.includes(idleDays[server] + " days"));
      assert.match(consentHtml, /Each renewal restarts the idle period/);
      assert.ok(consentHtml.includes(reviewDays[server] + " days"));
      assert.ok(
        consentHtml.includes(
          server === "admin" ? "Gemini (Google)" : "ChatGPT",
        ),
      );
      assert.ok(consentHtml.includes(redirect_uri));
      assert.doesNotMatch(consentHtml, /<script/i);
      const slovak = await fetch(challenge, {
        headers: { cookie: tokens[id], "accept-language": "sk-SK,sk" },
      });
      const sk = await slovak.text();
      assert.match(sk, /Povoliť prepojenie/);
      assert.ok(sk.includes(idleDays[server] + " dní"));
      assert.ok(sk.includes(reviewDays[server] + " dní"));
      assert.match(
        form.headers.get("content-security-policy"),
        /form-action 'self'(?:;|$)/,
      );
      const decide = async (approve) => {
        const back =
          pageFor && id !== "guest"
            ? await browserConsent(
                await pageFor(id, challenge),
                challenge,
                redirect_uri,
                approve ? "Allow connection" : "Decline",
              )
            : await clientReturn(
                await post(
                  challenge,
                  new URLSearchParams({
                    decision: approve ? "approve" : "deny",
                  }),
                  tokens[id],
                ),
              );
        assert.equal(back.origin + back.pathname, redirect_uri);
        assert.equal(back.searchParams.get("state"), state);
        assert.equal(back.searchParams.get("iss"), base);
        return back.searchParams;
      };
      if (server === "admin") {
        const declined = await decide(false);
        assert.equal(declined.get("error"), "access_denied");
        assert(!declined.has("code"));
      }
      const back = await decide(true);
      assert(!back.has("error"));
      const code = back.get("code");
      assert(code);
      const grant = {
        client_id,
        code,
        redirect_uri,
        code_verifier,
        grant_type: "authorization_code",
        resource: base,
      };
      const exchange = async (fields) =>
        post(config.token_endpoint, new URLSearchParams(fields));
      assert.equal(
        (
          await exchange({
            ...grant,
            code_verifier: code_verifier.split("").reverse().join(""),
          })
        ).status,
        400,
      );
      const auth = await (await exchange(grant)).json();
      assert(auth.access_token, JSON.stringify(auth));
      assert.equal(auth.scope, scope);
      const initial = await checkLifetime(db, server, auth);
      assert.equal((await exchange(grant)).status, 400);
      const refresh = {
        grant_type: "refresh_token",
        client_id,
        refresh_token: auth.refresh_token,
      };
      // Move the grant close to its idle deadline. Access has expired, but
      // the client can still renew without a browser session.
      const elapsed = (idleDays[server] - 1) * day;
      await db
        .prepare(
          "UPDATE mcpGrant SET created=created-?, until=until-?, expires=expires-? WHERE access=?",
        )
        .bind(elapsed, elapsed, elapsed, digest(auth.access_token))
        .run();
      const invalid = await exchange({
        ...refresh,
        scope:
          server === "admin" ? "pixea.admin offline_access" : "pixea.admin",
      });
      assert.equal(invalid.status, 400);
      assert.equal((await invalid.json()).error, "invalid_scope");
      const attempts = await Promise.all([
        exchange(refresh),
        exchange({ ...refresh, scope }),
      ]);
      assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 400]);
      const next = await attempts.find((r) => r.ok).json();
      assert(next.access_token && next.refresh_token);
      assert.notEqual(next.access_token, auth.access_token);
      assert.notEqual(next.refresh_token, auth.refresh_token);
      assert.equal(next.scope, scope);
      const renewed = await checkLifetime(db, server, next);
      assert.equal(renewed.created, initial.created - elapsed);
      assert(renewed.expires >= initial.expires);
      assert.equal((await exchange(refresh)).status, 400);
      const connectHeaders = { authorization: "Bearer " + next.access_token };
      const client = new Client({ name: "local-remote", version: "1" });
      const transport = new StreamableHTTPClientTransport(new URL(base), {
        requestInit: { headers: connectHeaders },
      });
      await client.connect(transport);
      const info = client.getServerVersion();
      assert.equal(info.name, expectedName);
      assert.equal(info.title, expectedTitle);
      if (id !== "guest") {
        const apps = await fetch(origin + "/api/connections", {
          headers: { cookie: tokens[id] },
        });
        assert.equal(apps.status, 200);
        const page = await apps.text();
        assert.ok(page.includes(expectedTitle + " · "));
        assert.match(page, /Reconnect by/);
      }
      const discovery = await fetch(base, {
        method: "POST",
        headers: { ...connectHeaders, "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "server/discover",
        }),
      });
      assert.deepEqual((await discovery.json()).result.serverInfo, info);
      t.after(() => client.close());
      const tools = (await client.listTools()).tools;
      for (const tool of tools)
        assert.deepEqual(tool._meta.securitySchemes, [
          { type: "oauth2", scopes: ["pixea." + server] },
        ]);
      const names = tools.map((t) => t.name);
      t.diagnostic(expectedTitle + " " + names.length + " tools");
      assert.equal(new Set(names).size, names.length);
      const call = async (name, args = {}) => {
        const r = await client.callTool({ name, arguments: args });
        assert(!r.isError, name + JSON.stringify(r.content));
        return r.structuredContent;
      };
      return {
        call,
        headers: connectHeaders,
        names,
        tools,
        client,
        revoke: () =>
          post(
            config.revocation_endpoint,
            new URLSearchParams({ token: next.access_token }),
          ),
      };
    }
    const staff = await connect("admin", "staff"),
      customer = await connect("customer", "buyer");
    let studio = await connect("studio", "editor");
    assert.equal(
      (
        await fetch(origin + "/mcp/admin", {
          method: "POST",
          headers: {
            ...customer.headers,
            "content-type": "application/json",
            cookie: tokens.staff,
          },
          body: "{}",
        })
      ).status,
      401,
    );
    verifyCoverage(
      [],
      {
        admin: staff.names,
        customer: customer.names,
        studio: studio.names,
      },
      remoteCoverage,
    );
    verifyOperations({
      admin: staff.tools,
      customer: customer.tools,
      studio: studio.tools,
    });
    for (const [name, definition] of Object.entries(reads)) {
      const published = [
        ...staff.tools,
        ...customer.tools,
        ...studio.tools,
      ].filter((tool) => tool.name === name);
      assert.equal(published.length, 1, name);
      for (const field of Object.keys(definition.inputSchema.shape))
        assert(
          field in published[0].inputSchema.properties,
          name + "." + field,
        );
    }
    const miss = await customer.client.callTool({
      name: "recover_order",
      arguments: { revision: "unknown" },
    });
    assert.equal(miss.isError, true);
    assert.equal(miss.structuredContent.error, "changed");
    assert.equal(miss.structuredContent.message, miss.content[0].text);
    assert(!customer.names.includes("pending_orders"));
    assert(!studio.names.includes("checkout"));
    assert(!customer.names.includes("update_order"));
    // Devices share a bag by signing in. No connection may invite another one.
    for (const { names } of [customer, studio, staff])
      assert.deepEqual(
        names.filter((name) => /pair|phone|qr|end_sharing/.test(name)),
        [],
      );
    assert(!studio.names.includes("update_order"));
    assert.match(
      (
        await customer.client.readResource({
          uri: "ui://pixea/summary-v1.html",
        })
      ).contents[0].text,
      /tools\/call/,
    );
    await staff.call("pending_orders");
    await staff.call("users");
    await staff.call("attention");
    assert.equal((await staff.call("reward_policy")).revision, 0);
    const quote = await customer.call("quote_prints", {
      productId: "sample",
      copies: [4, 3],
      dimensions: [100, 150],
    });
    assert.equal(quote.quantity, 7);
    assert.equal(quote.cents, 1400);
    const updated = await customer.call("quote_prints", {
      ...quote.quoteInput,
      copies: [4, 4],
    });
    assert.equal(updated.quantity, 8);
    assert.equal(updated.cents, 1600);
    const products = await customer.call("list_products", { locale: "en" });
    const bySlug = await customer.call("quote_prints", {
      locale: "en",
      slug: products.products.find((p) => p.productId === "sample").slug,
      dimensions: [100, 150],
      copies: [4, 3],
      shipping: { delivery: "zbox", point: "Z001", payment: "transfer" },
    });
    assert.equal(bySlug.cents, quote.cents);
    assert.equal(bySlug.total, quote.cents + 250);
    const gallery = await studio.call("create_gallery", { title: "Demo" });
    assert.equal(
      (await studio.call("list_galleries")).galleries[0].id,
      gallery.id,
    );
    if (pageFor) {
      const page = await pageFor("editor", "/en/gallery/manage/" + gallery.id);
      await page.getByRole("heading", { name: "Demo", exact: true }).waitFor();
      await page.getByText("Rename", { exact: true }).click();
      await page.locator("main input[name=title]").fill("Winter in the Tatras");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await page
        .getByRole("heading", { name: "Winter in the Tatras" })
        .waitFor();
      const fromWeb = await studio.call("gallery", { galleryId: gallery.id });
      assert.equal(fromWeb.title, "Winter in the Tatras");
      await studio.call("edit_gallery", {
        galleryId: gallery.id,
        revision: fromWeb.revision,
        operation: "rename",
        title: "Summer in the Tatras",
      });
      await page.reload();
      await page
        .getByRole("heading", { name: "Summer in the Tatras" })
        .waitFor();
      await page.close();
      t.diagnostic("Gallery edits verified in both directions");
    }
    async function upload(client, id, args) {
      const { picker } = await client.call("upload_photo", args);
      if (pageFor) {
        const page = await pageFor(id, picker);
        await page.locator("input[name=original]").setInputFiles({
          name: "photo.jpg",
          mimeType: "image/jpeg",
          buffer: original,
        });
        await page.getByRole("button", { name: "Upload photo" }).click();
        await page.getByRole("heading", { name: "Upload results" }).waitFor();
        await page.close();
        return;
      }
      const data = new FormData();
      data.set("decision", "approve");
      data.set(
        "original",
        new File([original], "photo.jpg", { type: "image/jpeg" }),
      );
      const r = await post(picker, data, tokens[id]);
      assert.equal(r.status, 200, (await r.text()).slice(-450));
    }
    const pendingId = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO galleryPhoto (id,galleryId,name,size) VALUES(?,?,?,?)",
      )
      .bind(pendingId, gallery.id, "photo.jpg", original.length)
      .run();
    const unfinished = await studio.call("gallery", { galleryId: gallery.id });
    assert.equal(unfinished.pending[0].id, pendingId);
    assert.equal(unfinished.count, 0);
    assert.equal(unfinished.remaining, unfinished.capacity - 1);
    assert(!unfinished.pending[0].download);
    await upload(studio, "editor", { galleryId: gallery.id, pendingId });
    assert.equal(
      (await studio.call("gallery", { galleryId: gallery.id })).pendingCount,
      0,
    );
    assert.equal(
      (await studio.call("gallery", { galleryId: gallery.id })).count,
      1,
    );
    const uploadLinks = await customer.call("upload_photo", {
      productId: "sample",
    });
    assert(uploadLinks.fullUploader.includes(uploadLinks.itemId));
    assert(uploadLinks.maxFileBytes > uploadLinks.multipartThreshold);
    await upload(customer, "buyer", { productId: "sample" });
    const bag = await customer.call("cart");
    const { itemId } = bag.items[0];
    assert(!JSON.stringify(bag).includes("share"));
    assert.deepEqual(bag.fileNumbers, {
      described: [],
      new: { itemId, numbers: [[1, 1]] },
    });
    const described = {
      itemId,
      saved: bag.saved,
      request: "File 1 once",
      order: {
        budget: null,
        items: [
          {
            product: "sample",
            size: [100, 150],
            options: [],
            files: [
              { from: 1, to: 1, each: 1, landscape: null, portrait: null },
            ],
          },
        ],
      },
    };
    const offer = await customer.call("print_instructions", described);
    assert.equal(offer.applied, false);
    const applied = await customer.call("print_instructions", {
      ...described,
      confirmation: offer.confirmation,
    });
    assert.equal(applied.applied, true);
    assert.deepEqual((await customer.call("cart")).fileNumbers.described, [
      [1, 1],
    ]);
    const view = await customer.call("print_item", { itemId });
    assert.equal(view.item.files.items[0].size, original.length);
    assert(!JSON.stringify(view).includes("s3Key"));
    const download = view.originals[0].download;
    assert.equal(
      (await fetch(download, { headers: { cookie: tokens.editor } })).status,
      404,
    );
    assert.deepEqual(
      Buffer.from(
        await (
          await fetch(download, { headers: { cookie: tokens.buyer } })
        ).arrayBuffer(),
      ),
      original,
    );
    const preview = await customer.client.callTool({
      name: "crop_preview",
      arguments: { itemId, photoId: view.item.files.items[0].id },
    });
    assert(!preview.isError);
    assert(!JSON.stringify(preview.content).includes("data:image"));

    if (view.item.needsConfirmation)
      await customer.call("confirm_settings", {
        itemId,
        saved: view.saved,
        cents: view.cents,
      });
    const cart = await customer.call("cart");
    const details = {
      email: "buyer@example.invalid",
      phone: "+421911123456",
      payment: "collection",
      delivery: "courier",
      address: { street: "Testovacia 1", city: "Bratislava", zip: "811 01" },
    };
    const draft = {
      ...details,
      address: { ...details.address, street: "Partial draft" },
    };
    const draftArgs = { cartId: cart.cartId };
    assert(
      (await customer.call("save_checkout_draft", { ...draftArgs, draft }))
        .saved,
    );
    assert.equal(
      (await customer.call("checkout_draft", draftArgs)).draft.address.street,
      "Partial draft",
    );
    const another = await connect("customer", "buyer");
    assert.equal((await another.call("checkout_draft", draftArgs)).draft, null);
    await another.revoke();
    const apps = await (
      await fetch(origin + "/api/connections?draft=apps", {
        headers: { cookie: tokens.buyer },
      })
    ).json();
    assert.equal(apps.length, 1);
    const draftUrl = origin + "/api/connections?draft=" + apps[0].id;
    const draftForm = new URLSearchParams({
      decision: "approve",
      target: JSON.stringify({ kind: "checkout", ...draftArgs }),
    });
    assert.equal((await post(draftUrl, draftForm, tokens.staff)).status, 403);
    assert.equal(
      (await (await post(draftUrl, draftForm, tokens.buyer)).json()).draft
        .address.street,
      "Partial draft",
    );
    draftForm.set("value", JSON.stringify(details));
    assert.equal((await post(draftUrl, draftForm, tokens.buyer)).status, 200);
    assert.equal(
      (await customer.call("checkout_draft", draftArgs)).draft.address.street,
      details.address.street,
    );
    assert(
      !(
        await db
          .prepare("SELECT payload FROM mcpDraft WHERE grantId=?")
          .bind(apps[0].id)
          .first("payload")
      ).includes(details.email),
    );
    if (pageFor) {
      const page = await pageFor("buyer", "/en/order?bag=1");
      const transfer = page
        .locator("details")
        .filter({ hasText: "Checkout draft in a connected app" });
      await transfer.locator("summary").click();
      await transfer.getByRole("button", { name: "Load", exact: true }).click();
      await transfer.getByText("Loaded. Check the details.").waitFor();
      assert.equal(
        await page.locator('input[name="street"]').inputValue(),
        details.address.street,
      );

      await page.locator('input[name="street"]').fill("Web draft");
      await transfer.getByRole("button", { name: "Send", exact: true }).click();
      await transfer.getByText("Sent to the app.").waitFor();
      assert.equal(
        (await customer.call("checkout_draft", draftArgs)).draft.address.street,
        "Web draft",
      );
      await page.close();
    }
    if (pageFor) {
      const phone = await pageFor("buyer", "/sk/objednavka?bag=1");
      await phone.setViewportSize({ width: 390, height: 844 });
      const transfer = phone
        .locator("details")
        .filter({ hasText: "Údaje objednávky v prepojenej aplikácii" });
      await transfer.locator("summary").click();
      await transfer
        .getByRole("button", { name: "Načítať", exact: true })
        .click();
      await transfer.getByText("Načítané. Skontrolujte údaje.").waitFor();
      assert.equal(
        await phone.locator('input[name="street"]').inputValue(),
        "Web draft",
      );
      assert(await transfer.evaluate((el) => el.scrollWidth <= el.clientWidth));

      await phone.close();
    }
    await customer.call("save_checkout_draft", { ...draftArgs, draft: null });
    assert.equal(
      (await customer.call("checkout_draft", draftArgs)).draft,
      null,
    );
    const approve = async (client, id, pending) => {
      const data = new URLSearchParams({ decision: "approve" });
      const review = await fetch(pending.approveAt, {
        headers: { cookie: tokens[id] },
      });
      assert.equal(review.status, 200, (await review.text()).slice(-300));
      const res = await post(pending.approveAt, data, tokens[id]);
      assert.equal(res.status, 200, (await res.text()).slice(-350));
      assert.equal(
        (await post(pending.approveAt, data, tokens[id])).status,
        400,
      );
      const state = await client.call("review_status", {
        reviewId: pending.reviewId,
      });
      assert.equal(
        state.state,
        "completed",
        JSON.stringify(state).slice(0, 250),
      );
      return state.result;
    };
    const editRoles = async (roles, mcpBeta) => {
      const { profile } = await staff.call("users", { userId: "editor" });
      const change = await staff.call("save_user", {
        userId: profile.id,
        email: profile.email,
        updated: profile.updated,
        roles,
        mcpBeta,
      });
      await approve(staff, "staff", change);
      const updated = await staff.call("users", { userId: "editor" });
      assert.deepEqual(updated.profile.roles, roles);
      assert.equal(updated.profile.mcpBeta, mcpBeta ?? profile.mcpBeta);
    };
    assert(!staff.names.includes("approve_professional"));
    await editRoles(["customer", "photographer", "admin"], true);
    // A promoted editor must complete MFA before any existing session or
    // grant can be used, even on the Studio audience.
    const oldStudio = studio;
    const previousStudio = () =>
      fetch(origin + "/mcp/studio", {
        method: "POST",
        headers: { ...oldStudio.headers, "content-type": "application/json" },
        body: "{}",
      });
    assert.equal((await previousStudio()).status, 401);
    const editorPending = await fetch(origin + "/api/auth/session", {
      headers: { cookie: tokens.editor },
    });
    assert.equal((await editorPending.json()).mfaPending, true);
    const editorLogin = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO session(sessionToken,userId,expires,signedInAt) VALUES (?,'editor',?,?)",
      )
      .bind(editorLogin, Date.now() + 3600000, Date.now())
      .run();
    const editorProof = (action, code) =>
      fetch(origin + "/api/mfa", {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          cookie: "authjs.session-token=" + editorLogin,
        },
        body: JSON.stringify({ action, code, method: "totp", add: true }),
      });
    const { TOTP } = await import("otpauth");
    const { secret: setupKey } = await (await editorProof("begin")).json();
    assert.ok(setupKey);
    const editorVerified = await editorProof(
      "finish",
      new TOTP({ secret: setupKey }).generate(),
    );
    assert.equal((await editorVerified.json()).ok, true);
    tokens.editor = editorVerified.headers
      .getSetCookie()
      .find((s) => s.startsWith("authjs.session-token="))
      .split(";")[0];
    assert.equal((await previousStudio()).status, 401);
    studio = await connect("studio", "editor");
    const dualStaff = await connect("admin", "editor");
    assert(dualStaff.names.includes("users"));
    assert(!studio.names.includes("users"));
    assert(!dualStaff.names.includes("save_studio"));
    const accounts = await staff.call("users", { search: "editor" });
    assert(JSON.stringify(accounts).includes("photographer"));
    assert(JSON.stringify(accounts).includes('"mcpBeta":true'));
    if (pageFor) {
      const account = await pageFor("staff", origin + "/en/users/editor");
      for (const role of ["Admin", "Photographer"])
        assert(
          await account
            .getByRole("checkbox", { name: role, exact: true })
            .isChecked(),
        );
      const checkbox = account.getByRole("checkbox", {
        name: /Allow connections/,
      });
      assert(await checkbox.isChecked());
      const setup = await pageFor("editor", origin + "/sk/auth?tab=mcp");
      for (const [label, server] of [
        ["Customer", "customer"],
        ["Studio", "studio"],
        ["Admin", "admin"],
      ]) {
        await setup
          .getByRole("button", { name: "Pixea " + label, exact: true })
          .click();
        assert.equal(
          await setup.getByLabel("MCP URL").inputValue(),
          origin + "/mcp/" + server,
        );
        await setup
          .getByText(new RegExp(idleDays[server] + " dní neobnoví"))
          .waitFor();
      }
      await setup.getByText("Gemini", { exact: true }).click();
      await setup.getByText(/Connected Apps/).waitFor();
      await setup.close();
      const others = await pageFor("buyer", origin + "/en/auth?tab=mcp");
      assert.equal(await others.getByRole("tab", { name: "MCP" }).count(), 0);
      await others.close();
      // Change membership in the UI and read it back through Pixea Admin.
      account.on("dialog", (dialog) => dialog.accept());
      for (const value of [false, true]) {
        await checkbox.setChecked(value);
        await account
          .getByRole("button", { name: "Save", exact: true })
          .click();
        await account
          .getByRole("button", { name: "Saved", exact: true })
          .waitFor();
        const { profile } = await staff.call("users", { userId: "editor" });
        assert.equal(profile.mcpBeta, value);
        await account.reload();
      }
      await account.close();
    }
    await editRoles(["customer", "photographer"]);
    if (pageFor) {
      const setup = await pageFor("editor", origin + "/en/auth?tab=mcp");
      await setup.getByRole("button", { name: "Pixea Studio" }).waitFor();
      assert.equal(
        await setup.getByRole("button", { name: "Pixea Admin" }).count(),
        0,
      );
      await setup.close();
    }
    await editRoles(["customer", "photographer"], false);
    assert.equal(
      (
        await fetch(origin + "/mcp/admin", {
          method: "POST",
          headers: { ...dualStaff.headers, "content-type": "application/json" },
          body: "{}",
        })
      ).status,
      401,
    );
    const logo = await studio.call("save_studio", {
      name: "Test Studio",
      accent: "#223344",
      typography: "fraunces",
      pickLogo: true,
    });
    const logoForm = new FormData();
    logoForm.set("decision", "approve");
    assert.equal(
      (await post(logo.approveAt, logoForm, tokens.editor)).status,
      400,
    );
    logoForm.set(
      "logo",
      new File([original], "logo.jpg", { type: "image/jpeg" }),
    );
    assert.equal(
      (await post(logo.approveAt, logoForm, tokens.editor)).status,
      200,
    );
    assert.equal(
      (await studio.call("review_status", { reviewId: logo.reviewId })).state,
      "completed",
    );
    assert.equal((await studio.call("studio")).hasLogo, true);
    assert.equal((await studio.call("studio")).typography, "fraunces");
    assert.ok(
      (
        await studio.client.callTool({
          name: "suggest_brand",
          arguments: { useSavedLogo: true },
        })
      ).isError,
    );
    assert.equal(brandRequests.length, 0);
    const suggested = await studio.call("suggest_brand", {
      ai: true,
      useSavedLogo: true,
    });
    assert.equal(suggested.options.length, 3);
    assert.equal(suggested.options[0].typography, "playfair-display");
    assert.equal(brandRequests.length, 1);
    assert.equal(brandRequests[0].input[0].content[1].type, "input_image");
    assert.equal((await studio.call("studio")).name, "Test Studio");
    assert.ok(!customer.names.includes("suggest_brand"));
    assert.ok(!staff.names.includes("suggest_brand"));
    const share = await studio.call("manage_gallery", {
      galleryId: gallery.id,
      revision: (await studio.call("gallery", { galleryId: gallery.id }))
        .revision,
      operation: "share",
    });
    const shared = await approve(studio, "editor", share);
    assert.equal(shared.shared, true);
    const extension = await studio.call("manage_gallery", {
      galleryId: gallery.id,
      revision: shared.revision,
      deadline: shared.expiresAt,
      operation: "extend",
      extra: 2,
    });
    const extended = await approve(studio, "editor", extension);
    assert.equal(extended.revision, shared.revision);
    assert.equal(extended.expiresAt, shared.expiresAt + 2 * 86400000);
    const manager = await (
      await fetch(origin + "/en/gallery/manage/" + gallery.id, {
        headers: { cookie: tokens.editor },
      })
    ).text();
    const secret = manager.match(
      new RegExp("#" + gallery.id + "[.]([a-zA-Z0-9_-]{43})"),
    )?.[1];
    assert(secret, "Missing manager link");
    const invitation = await customer.call("open_invitation");
    const galleryArgs = { galleryId: gallery.id };
    assert(
      (
        await customer.client.callTool({
          name: "shared_photos",
          arguments: galleryArgs,
        })
      ).isError,
    );
    const link = origin + "/en/gallery#" + gallery.id + "." + secret;
    const inviteForm = new URLSearchParams({ decision: "approve", link });
    assert.equal(
      (await post(invitation.openAt, inviteForm, tokens.staff)).status,
      403,
    );
    assert.equal(
      (
        await post(
          invitation.openAt,
          new URLSearchParams({
            decision: "approve",
            link: link.replace(origin, "https://wrong.invalid"),
          }),
          tokens.buyer,
        )
      ).status,
      403,
    );
    for (const badOrigin of ["null", "https://other.invalid"]) {
      assert.equal(
        (
          await fetch(invitation.openAt, {
            method: "POST",
            headers: { origin: badOrigin, cookie: tokens.buyer },
            body: inviteForm,
          })
        ).status,
        403,
      );
    }
    const redeemed = await post(invitation.openAt, inviteForm, tokens.buyer);
    assert.equal(redeemed.status, 200);
    const galleryCookie = redeemed.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (await customer.call("shared_galleries")).galleries[0].id,
      gallery.id,
    );
    if (pageFor) {
      const page = await pageFor("buyer", invitation.openAt);
      await page.locator("input[name=link]").fill(link);
      await page
        .getByRole("button", { name: "Open gallery", exact: true })
        .click();
      await page.getByRole("link", { name: /^Open / }).click();
      const transfer = page
        .locator("details")
        .filter({ hasText: "Favourites in a connected app" });
      await transfer.locator("summary").click();
      await customer.call("save_favourites", {
        ...galleryArgs,
        revision: shared.revision,
        indexes: [0],
      });
      await transfer.getByRole("button", { name: "Load", exact: true }).click();
      await transfer.getByText("Loaded. Check the details.").waitFor();
      assert.equal(
        await page.evaluate(
          (k) => sessionStorage.getItem(k),
          "favourites-" + gallery.id + "-" + shared.revision,
        ),
        "0",
      );
      await page.close();
    }
    const selection = {
      ...galleryArgs,
      revision: shared.revision,
      indexes: [0],
    };
    for (const bad of [
      { revision: 0 },
      { indexes: [1] },
      { indexes: [0, 0] },
    ]) {
      assert(
        (
          await customer.client.callTool({
            name: "save_favourites",
            arguments: { ...selection, ...bad },
          })
        ).isError,
      );
    }
    await customer.call("save_favourites", selection);
    const photoList = await customer.call("shared_photos", galleryArgs);
    assert.deepEqual(photoList.favourites, [0]);
    assert(!JSON.stringify(photoList).includes(secret));
    assert.equal(
      (await customer.call("download_selection", selection)).parts.length,
      1,
    );
    const galleryForm = new URLSearchParams({
      decision: "approve",
      target: JSON.stringify({
        kind: "favourites",
        ...galleryArgs,
        revision: shared.revision,
      }),
    });
    const buyerCookie = tokens.buyer + "; " + galleryCookie;
    assert.deepEqual(
      (await (await post(draftUrl, galleryForm, buyerCookie)).json()).draft,
      [0],
    );
    galleryForm.set("value", "[]");
    assert.equal((await post(draftUrl, galleryForm, buyerCookie)).status, 200);
    assert.deepEqual(
      (await customer.call("shared_photos", galleryArgs)).favourites,
      [],
    );
    tokens.guest = "cartId=" + crypto.randomUUID();
    const guest = await connect("customer", "guest");
    const guestInvite = await guest.call("open_invitation");
    assert.equal(
      (await post(guestInvite.openAt, inviteForm, tokens.guest)).status,
      200,
    );
    assert.equal(
      (await guest.call("shared_galleries")).galleries[0].id,
      gallery.id,
    );
    assert.equal((await guest.call("shared_photos", galleryArgs)).count, 1);
    const guest2 = await connect("customer", "guest");
    assert(
      (
        await guest2.client.callTool({
          name: "shared_photos",
          arguments: galleryArgs,
        })
      ).isError,
    );
    await guest2.revoke();
    const staleEdit = await studio.client.callTool({
      name: "edit_gallery",
      arguments: {
        galleryId: gallery.id,
        revision: shared.revision - 1,
        operation: "rename",
        title: "Stale",
      },
    });
    assert.equal(staleEdit.isError, true);
    await approve(
      studio,
      "editor",
      await studio.call("manage_gallery", {
        ...galleryArgs,
        revision: shared.revision,
        operation: "stop",
      }),
    );
    for (const recipient of [guest, customer]) {
      assert(
        (
          await recipient.client.callTool({
            name: "shared_photos",
            arguments: galleryArgs,
          })
        ).isError,
      );
      assert.equal(
        (await recipient.call("shared_galleries")).galleries.length,
        0,
      );
    }
    await guest.revoke();
    const orderInputs = { details, revision: cart.revision };
    const cancelled = await customer.call("checkout", orderInputs);
    await post(
      cancelled.approveAt,
      new URLSearchParams({ decision: "deny" }),
      tokens.buyer,
    );
    assert.equal(
      (await customer.call("review_status", { reviewId: cancelled.reviewId }))
        .state,
      "declined",
    );
    const pending = await customer.call("checkout", {
      details,
      revision: cart.revision,
    });
    assert.equal(
      (await fetch(pending.approveAt, { headers: { cookie: tokens.staff } }))
        .status,
      403,
    );
    // Simulate a lost result write after the business transaction. Keep the
    // real encrypted processing receipt and make approval replay impossible.
    await db
      .prepare(
        `CREATE TRIGGER lose_result BEFORE UPDATE OF result ON mcpReview
        WHEN NEW.tool IN ('checkout','update_order','export_month','record_materials','reply_to_shop')
        AND NEW.state='completed' BEGIN SELECT RAISE(IGNORE); END`,
      )
      .run();
    const status = (client, review) =>
      client.call("review_status", { reviewId: review.reviewId });
    const { id: orderId } = await approve(customer, "buyer", pending);
    assert(orderId);
    assert.equal((await status(customer, pending)).recovered, true);
    assert.equal(
      (await customer.call("recover_order", { revision: cart.revision })).id,
      orderId,
    );
    const accepted = await staff.call("order_details", { orderId });
    assert.equal(accepted.total, pending.review.total);
    assert.equal((await staff.call("print_files", { orderId })).count, 1);
    const proof = await staff.call("print_preview", {
      orderId,
      line: 0,
      photo: 0,
    });
    assert(proof.ppi > 0);
    assert.equal(proof.aspect, proof.area.width / proof.area.height);
    assert.equal(proof.quality, preview.structuredContent.quality);
    assert.deepEqual(proof.area, preview.structuredContent.area);
    const materials = await staff.call("record_materials", {
      orderId,
      itemId: accepted.snapshot.lines[0].item.id,
      entries: [{ name: "Paper", unit: "sheet", quantity: 1, unitCost: 0.25 }],
    });
    const decide = (url, decision, id = "staff") =>
      post(url, new URLSearchParams({ decision }), tokens[id]);
    assert.equal((await decide(materials.approveAt, "approve")).status, 200);
    assert.equal((await status(staff, materials)).state, "processing");
    assert.equal((await decide(materials.approveAt, "approve")).status, 400);
    // No reliable proof is available for this operation. Simulate the
    // interrupted state after the grace period, then verify as the owner.
    await db
      .prepare(
        "UPDATE mcpReview SET state='needs_verification' WHERE id=? AND state='processing'",
      )
      .bind(materials.reviewId)
      .run();
    const check = await status(staff, materials);
    assert.equal(check.state, "needs_verification");
    assert.equal(
      (await decide(check.verifyAt, "verified", "buyer")).status,
      403,
    );
    assert.equal((await decide(check.verifyAt, "approve")).status, 403);
    const confirmation = await fetch(check.verifyAt, {
      headers: { cookie: tokens.staff },
    });
    assert.equal(confirmation.status, 200);
    assert.match(await confirmation.text(), /Paper/);
    assert.equal((await decide(check.verifyAt, "verified")).status, 200);
    assert.equal((await decide(check.verifyAt, "absent")).status, 400);
    assert.equal((await status(staff, materials)).state, "verified_applied");
    const step = await staff.call("update_order", {
      orderId,
      revision: accepted.revision,
      status: "processed",
      note: "Printing today",
    });
    const stale = await staff.call("cancel_order", {
      orderId,
      revision: accepted.revision,
    });
    // A reply arriving after the staff review was prepared must stay unread.
    const incoming = await customer.call("reply_to_shop", {
      orderId,
      message: "Please wait for my change of address.",
    });
    await approve(customer, "buyer", incoming);
    const unread = async () =>
      (await staff.call("order_messages", { orderId })).entries.filter(
        (m) => m.pending,
      );
    const [reply] = await unread();
    assert(reply);
    const processed = await approve(staff, "staff", step);
    assert.equal(processed.status, "processed");
    assert.equal((await status(staff, step)).recovered, true);
    assert.equal(
      (
        await customer.client.callTool({
          name: "review_status",
          arguments: { reviewId: step.reviewId },
        })
      ).isError,
      true,
    );
    assert.equal(
      await db
        .prepare("SELECT count(*) n FROM outbox WHERE orderId=? AND note=?")
        .bind(orderId, "Printing today")
        .first("n"),
      1,
    );
    const staffPage =
      pageFor && (await pageFor("staff", "/en/orders/" + orderId));
    const mark = staffPage?.getByRole("button", {
      name: "Mark resolved",
      exact: true,
    });
    if (staffPage) {
      await staffPage
        .getByText("Please wait for my change of address.", { exact: true })
        .first()
        .waitFor();
      await mark.waitFor();
    }
    assert.deepEqual(await unread(), [reply]);
    await approve(
      staff,
      "staff",
      await staff.call("resolve_replies", { orderId, latest: reply.id }),
    );
    assert.deepEqual(await unread(), []);
    if (staffPage) {
      await staffPage.reload();
      await staffPage
        .getByText("Please wait for my change of address.", { exact: true })
        .first()
        .waitFor();
      assert.equal(await mark.count(), 0);
      await staffPage.close();
      t.diagnostic("Staff inbox state verified against the website");
    }
    await post(
      stale.approveAt,
      new URLSearchParams({ decision: "approve" }),
      tokens.staff,
    );
    assert.equal(
      (await staff.call("review_status", { reviewId: stale.reviewId })).state,
      "failed",
    );
    assert.equal(
      (await customer.call("receipt", { orderId })).status,
      "processed",
    );
    const delivery = await staff.call("update_order", {
      orderId,
      revision: accepted.revision + 1,
      status: "delivered",
    });
    await db
      .prepare(
        "INSERT INTO orderCorrection(id,orderId,version,flags) VALUES('request',?,1,'[]')",
      )
      .bind(orderId)
      .run();
    await post(
      delivery.approveAt,
      new URLSearchParams({ decision: "approve" }),
      tokens.staff,
    );
    assert.equal(
      (await staff.call("review_status", { reviewId: delivery.reviewId }))
        .state,
      "rejected",
    );
    assert.equal(
      (await customer.call("receipt", { orderId })).status,
      "processed",
    );
    // Change the month after requesting the export. A stale report has no URL.
    const period = new Intl.DateTimeFormat("sv-SE", {
      year: "numeric",
      month: "2-digit",
      timeZone: "Europe/Bratislava",
    }).format(new Date());
    const month = () => staff.call("accounting_month", { period });
    const archive = (revision) =>
      staff.call("export_month", { period, revision });
    const first = await month();
    const planned = await archive(first.revision);
    await approve(
      staff,
      "staff",
      await staff.call("record_payment", {
        orderId,
        method: "collection",
        cents: accepted.total,
      }),
    );
    const current = await month();
    assert.notEqual(current.revision, first.revision);
    await post(
      planned.approveAt,
      new URLSearchParams({ decision: "approve" }),
      tokens.staff,
    );
    const refused = await staff.call("review_status", {
      reviewId: planned.reviewId,
    });
    assert.equal(refused.state, "rejected");
    assert.equal(refused.result.download, undefined);
    assert.equal(
      await db
        .prepare("SELECT count(*) n FROM accountingReport WHERE revision=?")
        .bind(first.revision)
        .first("n"),
      0,
    );
    const fresh = await archive(current.revision);
    const exported = await approve(staff, "staff", fresh);
    assert.equal((await status(staff, fresh)).recovered, true);
    assert.equal(exported.report.revision, current.revision);
    assert(exported.download.endsWith(current.revision));

    const versions = await staff.call("accounting_versions", { period });
    assert(
      versions.versions.some(
        (v) =>
          v.revision === current.revision && v.download === exported.download,
      ),
    );
    const documents = await staff.call("order_documents", { orderId });
    assert.deepEqual(documents.refunds, []);
    assert.deepEqual(documents.deliveries, []);
    assert.deepEqual(
      documents.invoices,
      (await customer.call("receipt", { orderId })).invoices,
    );
    assert.equal((await staff.call("shop_capabilities")).bankMatching, false);
    assert((await staff.call("product_draft_schema")).schema.properties);
    assert.equal(
      (await staff.call("product_draft_schema", { values: {} })).valid,
      false,
    );
    const settings = await staff.call("shop_details");
    assert(settings.available);
    assert.equal(settings.delivery.packeta, 369);
    assert(staff.names.includes("save_delivery_settings"));
    assert(!customer.names.includes("save_delivery_settings"));
    assert(!studio.names.includes("save_delivery_settings"));
    const change = {
      revision: settings.revision,
      values: { ...settings.current, email: "shop@example.invalid" },
    };
    assert.equal(
      (
        await staff.call("check_shop_details", {
          ...change,
          values: { ...change.values, email: "invalid" },
        })
      ).valid,
      false,
    );
    assert.equal((await staff.call("check_shop_details", change)).valid, true);
    const save = await staff.call("save_shop_details", change);
    const concurrent = await staff.call("save_shop_details", change);
    const submit = (pending, confirmation) =>
      post(
        pending.approveAt,
        new URLSearchParams({ decision: "approve", confirmation }),
        tokens.staff,
      );
    assert.equal((await submit(save, "")).status, 400);
    assert.equal(
      (await staff.call("shop_details")).revision,
      settings.revision,
    );
    if (pageFor) {
      const page = await pageFor("staff", save.approveAt);
      await page.locator("input[name=confirmation]").fill("pixea");
      await page.getByRole("button", { name: "Approve once" }).click();
      await page.getByRole("heading", { name: "Review result" }).waitFor();
      await page.close();
    } else assert.equal((await submit(save, "pixea")).status, 200);
    assert.equal((await status(staff, save)).state, "completed");
    await submit(concurrent, "pixea");
    assert.equal((await status(staff, concurrent)).state, "failed");
    const modified = await staff.call("shop_details");
    assert.equal(modified.history.length, settings.history.length + 1);
    assert.equal(modified.history[0].changes[0].to, change.values.email);
    assert.equal(
      (await customer.call("shop_information")).support.email,
      change.values.email,
    );
    assert(!customer.names.includes("shop_details"));
    assert(!studio.names.includes("save_shop_details"));
    const attachment = (path) => ({
      productId: "sample",
      file: {
        file_id: "file-synthetic",
        file_name: "print.jpg",
        download_url: "https://files.oaiusercontent.com/" + path,
      },
    });
    const bucket = await mf.getR2Bucket("PHOTOS");
    const keys = async () =>
      (await bucket.list({ prefix: "original/" })).objects.map((o) => o.key);
    const before = new Set(await keys());
    const blocked = await customer.client.callTool({
      name: "upload_photo",
      arguments: attachment("redirect"),
    });
    assert.equal(blocked.isError, true);
    const added = await customer.call("upload_photo", attachment("original"));
    assert.deepEqual(downloads, ["/redirect", "/original"]);
    assert.equal(added.size, original.length);
    assert(added.width > 0 && added.height > 0);
    const newKeys = (await keys()).filter((key) => !before.has(key));
    assert.equal(newKeys.length, 1);
    const stored = await bucket.get(newKeys[0]);
    assert.deepEqual(Buffer.from(await stored.arrayBuffer()), original);
    await db
      .prepare("UPDATE user SET roles=json_array('customer') WHERE id='staff'")
      .run();
    const denied = async (server, c) =>
      assert.equal(
        (
          await fetch(origin + "/mcp/" + server, {
            method: "POST",
            headers: { ...c.headers, "content-type": "application/json" },
            body: "{}",
          })
        ).status,
        401,
      );
    await denied("admin", staff);
    await db
      .prepare("UPDATE user SET roles=json_array('customer') WHERE id='editor'")
      .run();
    await denied("studio", studio);
    await customer.revoke();
    await denied("customer", customer);
  },
);
test(
  "production requires signed storefront access and a selected verified account with the requested role",
  { skip: !built },
  async (t) => {
    // All requests below use a disposable Miniflare instance. Its outbound
    // service supplies a local identity provider key. No network credentials.
    const { SignJWT, exportJWK, generateKeyPair } = await import("jose");
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const kid = "fixture";
    const { mf, db, close, mail } = await startShop({
      mcpAccessKeys: [{ ...(await exportJWK(publicKey)), kid, alg: "RS256" }],
    });
    t.after(close);
    const root = "https://pixea.sk";
    const send = (path, init = {}) =>
      mf.dispatchFetch(root + path, { redirect: "manual", ...init });
    for (const retired of ["professionals", "staff"]) {
      for (const path of [
        "/mcp/" + retired,
        "/mcp/" + retired + "/.well-known/oauth-authorization-server",
        "/.well-known/oauth-protected-resource/mcp/" + retired,
        "/.well-known/oauth-authorization-server/mcp/" + retired,
      ]) {
        assert(!machinePaths.includes(path));
        assert.equal((await send(path)).status, 404, path);
      }
      for (const suffix of ["", "/register", "/token", "/revoke"]) {
        const path = "/mcp/" + retired + suffix;
        assert(!machinePaths.includes(path));
        assert.equal((await send(path, { method: "POST" })).status, 404, path);
      }
    }
    const resource = root + "/mcp/customer";
    const metadata = await send(
      "/.well-known/oauth-authorization-server/mcp/customer",
    );
    assert.equal(metadata.status, 200);
    assert.equal((await metadata.json()).issuer, resource);
    for (const server of ["customer", "studio", "admin"]) {
      const protectedResource = await send(
        "/.well-known/oauth-protected-resource/mcp/" + server,
      );
      assert.equal(
        (await protectedResource.json()).resource,
        root + "/mcp/" + server,
      );
      assert.equal((await send("/mcp/" + server)).status, 401);
    }
    assert.equal(
      (await mf.dispatchFetch("https://dev.pixea.sk/mcp/customer")).status,
      404,
    );
    assert.equal(
      (await mf.dispatchFetch("https://studio.pixea.sk/mcp/customer")).status,
      404,
    );
    const sign = (aud, expiry = "5m") =>
      new SignJWT({ email: "tester@example.invalid" })
        .setIssuer("https://black-firefly-94bf.cloudflareaccess.com")
        .setAudience(aud)
        .setSubject("tester")
        .setIssuedAt()
        .setExpirationTime(expiry)
        .setProtectedHeader({ alg: "RS256", kid })
        .sign(privateKey);
    const audience =
      "4ea2bfecdba42f8ae6f564fb754d18024a7a9e84cacd488ad5d517e726f89746";
    const assertion = await sign(audience);
    const guest = "cartId=" + crypto.randomUUID();
    // The verified Pixea login and the tester's storefront email may differ.
    const addLogin = async (id, role, verified = true) => {
      const session = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO user(id,email,emailVerified,roles) VALUES(?,?,?,?)",
        )
        .bind(
          id,
          id + "@example.invalid",
          verified ? Date.now() : null,
          JSON.stringify(
            role === "admin"
              ? ["customer", "photographer", "admin"]
              : ["customer"],
          ),
        )
        .run();
      await db
        .prepare(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
        )
        .bind(session, id, Date.now() + 3600000)
        .run();
      return "__Secure-authjs.session-token=" + session;
    };
    const enroll = (id) =>
      db
        .prepare(
          "INSERT INTO mcpBeta(userId,email) SELECT id,email FROM user WHERE id=?",
        )
        .bind(id)
        .run();
    const browser = {
      "cf-access-jwt-assertion": assertion,
      cookie: await addLogin("buyer", "customer"),
      origin: root,
    };
    const admin = { ...browser, cookie: await addLogin("admin", "admin") };
    const unverified = {
      ...browser,
      cookie: await addLogin("pending", "admin", false),
    };
    await enroll("pending");
    await db.prepare("INSERT INTO photographer(userId) VALUES('admin')").run();
    const json = (data, headers = {}) => ({
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(data),
    });
    const redirect_uri =
      "https://chatgpt.com/connector_platform_oauth_redirect";
    const registered = await send(
      "/mcp/customer/register",
      json({ redirect_uris: [redirect_uri] }),
    );
    assert.equal(registered.status, 201);
    const { client_id } = await registered.json();
    const code_verifier = randomBytes(32).toString("base64url");
    const query = new URLSearchParams({
      resource,
      response_type: "code",
      code_challenge: createHash("sha256")
        .update(code_verifier)
        .digest("base64url"),
      code_challenge_method: "S256",
      state: "test",
      client_id,
      redirect_uri,
    });
    const consent = "/api/connections?server=customer&" + query;
    for (const headers of [
      browser,
      admin,
      unverified,
      { ...browser, cookie: guest },
    ]) {
      for (const path of [
        consent,
        "/api/connections",
        "/api/connections?draft=apps",
      ]) {
        const denied = await send(path, { headers });
        assert.equal(denied.status, 403);
        assert.equal(
          denied.headers.get("set-cookie")?.includes("cartId=") ?? false,
          false,
        );
      }
    }
    await enroll("buyer");
    for (const headers of [
      { cookie: browser.cookie },
      { ...browser, cookie: guest },
      { ...browser, "cf-access-jwt-assertion": await sign("different-app") },
      { ...browser, "cf-access-jwt-assertion": await sign(audience, "-10s") },
    ])
      assert.equal((await send(consent, { headers })).status, 403);
    const prompt = await send(consent, {
      headers: {
        ...browser,
        "x-forwarded-host": "unrelated.example",
        "x-forwarded-proto": "http",
      },
    });
    assert.equal(prompt.status, 200);
    const html = await prompt.text();
    assert.match(html, /LIVE SHOP/);
    assert.match(html, /180 days/);
    assert.doesNotMatch(html, /TEST DATA/);
    assert.equal(
      (
        await send("/api/connections?server=admin&" + query, {
          headers: browser,
        })
      ).status,
      403,
    );
    const form = (fields, headers = {}) => ({
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        ...headers,
      },
      body: new URLSearchParams(fields).toString(),
    });
    assert.equal(
      (
        await send(
          consent,
          form(
            { decision: "approve" },
            { ...browser, origin: "https://other.invalid" },
          ),
        )
      ).status,
      403,
    );
    const approve = (path, headers) =>
      send(path, form({ decision: "approve" }, headers));
    assert.equal((await approve(consent, admin)).status, 403);
    await enroll("admin");
    for (const role of ["studio", "admin"]) {
      const base = root + "/mcp/" + role;
      const registration = await send(
        "/mcp/" + role + "/register",
        json({ redirect_uris: [redirect_uri] }),
      );
      const params = new URLSearchParams(query);
      params.set("client_id", (await registration.json()).client_id);
      params.set("resource", base);
      params.set("scope", "pixea." + role + " offline_access");
      const path = "/api/connections?server=" + role + "&" + params;
      assert.equal((await approve(path, browser)).status, 403);
      const permission = await approve(path, admin);
      const callback = await clientReturn(permission);
      const token = await send(
        "/mcp/" + role + "/token",
        form({
          grant_type: "authorization_code",
          code: callback.searchParams.get("code"),
          client_id: params.get("client_id"),
          redirect_uri,
          code_verifier,
          resource: base,
        }),
      );
      assert.equal(token.status, 200);
      const issued = await token.json();
      await checkLifetime(db, role, issued);
      assert.equal(issued.scope, params.get("scope"));
      const auth = {
        authorization: "Bearer " + issued.access_token,
      };
      const list = json({ jsonrpc: "2.0", id: 2, method: "tools/list" }, auth);
      assert.equal((await send("/mcp/" + role, list)).status, 200);
      // Project a pre-MFA grant while leaving the account and invitation intact.
      const setProof = (proof) =>
        db
          .prepare(
            "UPDATE mcpGrant SET mfaMethod=? WHERE principal='u:admin' AND server=?",
          )
          .bind(proof, role)
          .run();
      await setProof(null);
      assert.equal((await send("/mcp/" + role, list)).status, 401);
      const old = await send(
        "/mcp/" + role + "/token",
        form({
          grant_type: "refresh_token",
          client_id: params.get("client_id"),
          refresh_token: issued.refresh_token,
        }),
      );
      assert.equal(old.status, 400);
      await setProof("passkey");
      assert.equal((await send("/mcp/" + role, list)).status, 200);
      await db
        .prepare(
          role === "admin"
            ? "UPDATE user SET roles=json_array('customer') WHERE id='admin'"
            : "UPDATE user SET roles=json_array('customer','admin') WHERE id='admin'",
        )
        .run();
      assert.equal((await send("/mcp/" + role, list)).status, 401);
      const denied = await send(
        "/mcp/" + role + "/token",
        form({
          grant_type: "refresh_token",
          client_id: params.get("client_id"),
          refresh_token: issued.refresh_token,
        }),
      );
      assert.equal(denied.status, 400);
      assert.equal((await denied.json()).error, "invalid_grant");
    }
    const approved = await approve(consent, browser);
    const returned = await clientReturn(approved);
    assert.equal(returned.origin + returned.pathname, redirect_uri);
    assert.equal(returned.searchParams.get("state"), "test");
    const code = returned.searchParams.get("code");
    assert(code);
    const exchange = await send(
      "/mcp/customer/token",
      form({
        grant_type: "authorization_code",
        code,
        client_id,
        redirect_uri,
        code_verifier,
        resource,
      }),
    );
    assert.equal(exchange.status, 200);
    const issued = await exchange.json();
    await checkLifetime(db, "customer", issued);
    const { access_token, refresh_token } = issued;
    assert(access_token);
    const auth = { authorization: "Bearer " + access_token };
    const tools = { jsonrpc: "2.0", id: 2, method: "tools/list" };
    assert.equal((await send("/mcp/admin", json(tools, auth))).status, 401);
    const startup = await send(
      "/mcp/customer",
      json({ jsonrpc: "2.0", id: 1, method: "initialize" }, auth),
    );
    assert.match((await startup.json()).result.instructions, /Live Pixea shop/);
    const list = await send("/mcp/customer", json(tools, auth));
    assert.equal(list.status, 200);
    const names = (await list.json()).result.tools.map((t) => t.name);
    assert(names.includes("quote_prints") && !names.includes("update_order"));
    const info = await send(
      "/mcp/customer",
      json(
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: {
            name: "shop_information",
            arguments: { locale: "en", policy: "terms" },
          },
        },
        auth,
      ),
    );
    const shop = (await info.json()).result.structuredContent;
    assert.equal(shop.checkout, false);
    assert.equal(shop.policy, undefined);
    const requestTools = async (token) =>
      (
        await send(
          "/mcp/customer",
          json(tools, { authorization: "Bearer " + token }),
        )
      ).status;
    const refresh = (token) =>
      send(
        "/mcp/customer/token",
        form({
          grant_type: "refresh_token",
          client_id,
          refresh_token: token,
          resource,
        }),
      );
    // A prior rollout's unbound grant must remain unusable, even for an invitee.
    await db
      .prepare("UPDATE mcpGrant SET betaUserId=NULL WHERE server='customer'")
      .run();
    assert.equal(await requestTools(access_token), 401);
    assert.equal((await refresh(refresh_token)).status, 400);
    await db
      .prepare("UPDATE mcpGrant SET betaUserId='buyer' WHERE server='customer'")
      .run();
    await db
      .prepare("UPDATE user SET email='other@example.invalid' WHERE id='buyer'")
      .run();
    assert.equal((await send(consent, { headers: browser })).status, 403);
    assert.equal(await requestTools(access_token), 401);
    assert.equal((await refresh(refresh_token)).status, 400);
    await db
      .prepare("UPDATE user SET email='buyer@example.invalid' WHERE id='buyer'")
      .run();
    // Even a valid beta member cannot revive an expired renewable grant.
    await db
      .prepare("UPDATE mcpGrant SET expires=0 WHERE access=?")
      .bind(digest(access_token))
      .run();
    assert.equal((await refresh(refresh_token)).status, 400);
    await db
      .prepare("UPDATE mcpGrant SET expires=? WHERE access=?")
      .bind(Date.now() + day, digest(access_token))
      .run();
    const rotated = await refresh(refresh_token);
    assert.equal(rotated.status, 200);
    const next = await rotated.json();
    await checkLifetime(db, "customer", next);
    assert.equal(await requestTools(next.access_token), 200);

    // A client renewing minutes before review gets only the remaining time.
    // Use a separate grant so the normal beta revocation scenario stays intact.
    const shortId = "v2.offline." + randomBytes(32).toString("base64url");
    const shortRefresh = randomBytes(32).toString("base64url");
    const review = Date.now() + 300000;
    await db
      .prepare(
        "INSERT INTO mcpGrant(id,server,origin,client,callback,challenge,principal,identity,refresh,created,expires,betaUserId) SELECT ?,server,origin,client,callback,challenge,principal,identity,?,?,?,betaUserId FROM mcpGrant WHERE access=?",
      )
      .bind(
        shortId,
        digest(shortRefresh),
        review - reviewDays.customer * day,
        review + day,
        digest(next.access_token),
      )
      .run();
    const capped = await refresh(shortRefresh);
    assert.equal(capped.status, 200);
    const short = await capped.json();
    assert(short.expires_in > 0 && short.expires_in <= 300);
    const stored = await db
      .prepare("SELECT until,expires FROM mcpGrant WHERE id=?")
      .bind(shortId)
      .first();
    assert.equal(stored.expires, review);
    assert(stored.until <= review);
    assert.equal(await requestTools(short.access_token), 200);
    const apps = await send("/api/connections", { headers: browser });
    assert.match(await apps.text(), /reconnect now in your app/);
    // Simulate an existing grant past review whose access and idle timers
    // are both still in the future. Reads and renewal must fail together.
    await db
      .prepare("UPDATE mcpGrant SET created=created-? WHERE id=?")
      .bind(day, shortId)
      .run();
    assert.equal(await requestTools(short.access_token), 401);
    const refused = await refresh(short.refresh_token);
    assert.equal(refused.status, 400);
    assert.equal((await refused.json()).error, "invalid_grant");
    assert.doesNotMatch(
      await (await send("/api/connections", { headers: browser })).text(),
      /reconnect now in your app/,
    );

    // Reproduce an existing fixed-term consent near its original deadline.
    const legacy = randomBytes(32).toString("base64url");
    const oldToken = randomBytes(32).toString("base64url");
    const deadline = Date.now() + 300000;
    await db
      .prepare(
        "INSERT INTO mcpGrant(id,server,origin,client,callback,challenge,principal,identity,refresh,created,expires,betaUserId) SELECT ?,server,origin,client,callback,challenge,principal,identity,?,?,?,betaUserId FROM mcpGrant WHERE access=?",
      )
      .bind(
        legacy,
        digest(oldToken),
        deadline - day,
        deadline,
        digest(next.access_token),
      )
      .run();
    const old = await refresh(oldToken);
    assert.equal(old.status, 200);
    const fixed = await old.json();
    assert(fixed.expires_in > 0 && fixed.expires_in <= 300);
    assert.equal(
      await db
        .prepare("SELECT expires FROM mcpGrant WHERE id=?")
        .bind(legacy)
        .first("expires"),
      deadline,
    );
    await db
      .prepare("UPDATE mcpGrant SET expires=0 WHERE id=?")
      .bind(legacy)
      .run();
    assert.equal((await refresh(fixed.refresh_token)).status, 400);
    const pending = await approve(consent, browser);
    const pendingCallback = await clientReturn(pending);
    await db.prepare("DELETE FROM mcpBeta WHERE userId='buyer'").run();
    assert.equal((await approve(consent, browser)).status, 403);
    assert.equal(await requestTools(next.access_token), 401);
    assert.equal((await refresh(next.refresh_token)).status, 400);
    await enroll("buyer");
    assert.equal(await requestTools(next.access_token), 401);
    assert.equal(
      (
        await send(
          "/mcp/customer/token",
          form({
            grant_type: "authorization_code",
            code: pendingCallback.searchParams.get("code"),
            client_id,
            redirect_uri,
            code_verifier,
            resource,
          }),
        )
      ).status,
      400,
    );
    assert.equal(
      await db
        .prepare("SELECT count(*) AS n FROM mcpGrant WHERE betaUserId='admin'")
        .first("n"),
      2,
    );
    const again = await approve(consent, browser);
    const active = await send(
      "/mcp/customer/token",
      form({
        grant_type: "authorization_code",
        code: (await clientReturn(again)).searchParams.get("code"),
        client_id,
        redirect_uri,
        code_verifier,
        resource,
      }),
    );
    assert.equal(active.status, 200);
    const fresh = (await active.json()).access_token;
    assert.equal(await requestTools(fresh), 200);
    assert.equal(
      (await send("/mcp/customer/revoke", form({ token: fresh }))).status,
      200,
    );
    assert.equal(await requestTools(fresh), 401);
    assert.equal(mail.length, 0);
  },
);

test("production ingress requires explicit configuration and a rate limit and only passes approved headers", async () => {
  const base = "https://pixea.sk";
  const req = new Request(base + "/mcp/customer", {
    headers: {
      "cf-access-jwt-assertion": "browser",
      cookie: "cartId=guest",
      "next-action": "action",
      authorization: "Bearer example",
    },
  });
  const ready = {
    PIXEA_ENVIRONMENT: "production",
    PIXEA_MCP: "private",
    TIMING_LIMIT: { limit: async () => ({ success: true }) },
  };
  const handle = async (clean) => {
    assert.equal(clean.headers.get("authorization"), "Bearer example");
    for (const key of ["cookie", "cf-access-jwt-assertion", "next-action"])
      assert(!clean.headers.has(key));
    return new Response("ok", { headers: { "set-cookie": "test=1" } });
  };
  for (const env of [
    { ...ready, PIXEA_MCP: "off" },
    { ...ready, TIMING_LIMIT: undefined },
    { ...ready, PIXEA_ENVIRONMENT: "preview" },
  ])
    assert.equal((await machineRequest(req, env, handle)).status, 404);
  for (const path of [
    "/api/connections",
    "/mcp/customer?extra=1",
    "/mcp/unknown",
    "/en/order",
  ])
    assert.equal(
      (await machineRequest(new Request(base + path), ready, handle)).status,
      404,
    );
  assert.equal(
    (
      await machineRequest(
        req,
        { ...ready, TIMING_LIMIT: { limit: async () => ({ success: false }) } },
        handle,
      )
    ).status,
    429,
  );
  const response = await machineRequest(req, ready, handle);
  assert.equal(response.status, 200);
  assert(!response.headers.has("set-cookie"));
  assert.match(response.headers.get("cache-control"), /no-store/);
});
