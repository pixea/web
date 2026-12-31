import { verifyCoverage, remoteCoverage } from "./coverage.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { startShop } from "../browser/local.mjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { machinePaths, machineRequest } from "./paths.mjs";

test("dev ingress drops browser credentials, persona and Next headers", async () => {
  assert.equal(machinePaths.length, new Set(machinePaths).size);
  assert(
    !machinePaths.some((p) => p.includes("*") || p.includes("connections")),
  );
  const r = new Request("https://dev.pixea.sk/mcp/staff", {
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

test(
  "remote Pixea OAuth and print workflow",
  { skip: !existsSync(".open-next/test-bundle/worker.js") },
  async (t) => {
    const original = readFileSync("public/family.jpg");
    const downloads = [];
    const { db, origin, close, mf } = await startShop({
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
    for (const sql of readFileSync("mcp/preview.sql", "utf8").split(";"))
      if (sql.trim()) await db.prepare(sql).run();
    const tokens = {};
    for (const id of ["editor", "staff", "buyer"]) {
      const token = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO user(id,email,emailVerified,role) VALUES(?,?,?,?)",
        )
        .bind(
          id,
          id + "@example.invalid",
          Date.now(),
          id === "staff" ? "admin" : "customer",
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
    await db
      .prepare("INSERT INTO photographer(userId,enabled) VALUES('editor',1)")
      .run();
    const post = (path, body, cookie) =>
      fetch(path, {
        method: "POST",
        body,
        headers: { origin, ...(cookie && { cookie }) },
        redirect: "manual",
      });
    async function connect(server, id) {
      const base = origin + "/mcp/" + server;
      const denied = await fetch(base, { headers: { cookie: tokens.staff } });
      assert.equal(denied.status, 401, base);
      const meta = await fetch(
        origin + "/.well-known/oauth-protected-resource/mcp/" + server,
      );
      assert.equal(meta.status, 200);
      assert.equal((await meta.json()).resource, base);
      const authData = await fetch(
        origin + "/.well-known/oauth-authorization-server/mcp/" + server,
      );
      assert.equal(authData.status, 200);
      const config = await authData.json();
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
      const callbacks = server === "staff" ? google : [chat];
      const redirect_uri = callbacks[0];
      const registered = await register(...callbacks);
      assert.equal(registered.status, 201);
      const { client_id } = await registered.json();
      assert(client_id);
      const code_verifier = randomBytes(32).toString("base64url");
      const code_challenge = createHash("sha256")
        .update(code_verifier)
        .digest("base64url");
      const challenge =
        config.authorization_endpoint +
        "&" +
        new URLSearchParams({
          resource: base,
          response_type: "code",
          code_challenge,
          code_challenge_method: "S256",
          state: "abc",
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
      assert.equal(form.status, 200, (await form.text()).slice(-400));
      const consent = await post(
        challenge,
        new URLSearchParams({ decision: "approve" }),
        tokens[id],
      );
      assert.equal(consent.status, 303, (await consent.text()).slice(-400));
      const back = new URL(consent.headers.get("location"));
      assert.equal(back.searchParams.get("iss"), base);
      const code = back.searchParams.get("code");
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
      assert.equal((await exchange(grant)).status, 400);
      const refresh = {
        grant_type: "refresh_token",
        client_id,
        refresh_token: auth.refresh_token,
      };
      const next = await (await exchange(refresh)).json();
      assert(next.access_token);
      assert.equal((await exchange(refresh)).status, 400);
      const connectHeaders = { authorization: "Bearer " + next.access_token };
      const client = new Client({ name: "local-remote", version: "1" });
      const transport = new StreamableHTTPClientTransport(new URL(base), {
        requestInit: { headers: connectHeaders },
      });
      await client.connect(transport);
      t.after(() => client.close());
      const tools = (await client.listTools()).tools;
      const names = tools.map((t) => t.name);
      t.diagnostic(server + " " + names.length + " tools");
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
        client,
        revoke: () =>
          post(
            config.revocation_endpoint,
            new URLSearchParams({ token: next.access_token }),
          ),
      };
    }
    const staff = await connect("staff", "staff"),
      customer = await connect("customer", "buyer"),
      studio = await connect("professionals", "editor");
    assert.equal(
      (
        await fetch(origin + "/mcp/staff", {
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
        staff: staff.names,
        customer: customer.names,
        professionals: studio.names,
      },
      remoteCoverage,
    );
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
    const gallery = await studio.call("create_gallery", { title: "Demo" });
    assert.equal(
      (await studio.call("list_galleries")).galleries[0].id,
      gallery.id,
    );
    async function upload(client, id, args) {
      const { picker } = await client.call("upload_photo", args);
      const data = new FormData();
      data.set("decision", "approve");
      data.set(
        "original",
        new File([original], "photo.jpg", { type: "image/jpeg" }),
      );
      const r = await post(picker, data, tokens[id]);
      assert.equal(r.status, 200, (await r.text()).slice(-450));
    }
    await upload(studio, "editor", { galleryId: gallery.id });
    assert.equal(
      (await studio.call("gallery", { galleryId: gallery.id })).count,
      1,
    );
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
    const planned = await customer.call("print_instructions", described);
    assert.equal(planned.applied, false);
    const applied = await customer.call("print_instructions", {
      ...described,
      confirmation: planned.confirmation,
    });
    assert.equal(applied.applied, true);
    assert.deepEqual((await customer.call("cart")).fileNumbers.described, [
      [1, 1],
    ]);
    const view = await customer.call("print_item", { itemId });
    assert.equal(view.item.files.items[0].size, original.length);
    assert(!JSON.stringify(view).includes("s3Key"));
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
    const share = await studio.call("manage_gallery", {
      galleryId: gallery.id,
      revision: (await studio.call("gallery", { galleryId: gallery.id }))
        .revision,
      operation: "share",
    });
    assert.equal((await approve(studio, "editor", share)).shared, true);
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
    const { id: orderId } = await approve(customer, "buyer", pending);
    assert(orderId);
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
    assert.equal(await approve(staff, "staff", materials), "saved");
    const step = await staff.call("update_order", {
      orderId,
      revision: accepted.revision,
      status: "processed",
    });
    const stale = await staff.call("cancel_order", {
      orderId,
      revision: accepted.revision,
    });
    await approve(staff, "staff", step);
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
    await db.prepare("UPDATE user SET role='customer' WHERE id='staff'").run();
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
    await denied("staff", staff);
    await db.prepare("UPDATE photographer SET enabled=0").run();
    await denied("professionals", studio);
    await customer.revoke();
    await denied("customer", customer);
  },
);
