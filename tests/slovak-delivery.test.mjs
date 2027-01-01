import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { shippingQuote } from "../src/shop/delivery.ts";
import { skPoints, runPacketa } from "../src/shop/packeta.ts";

const buyer = {
  email: "test@example.invalid",
  recipient: "Ján Test",
  phone: "0900 111 222",
  payment: "collection",
};
const point = {
  country: "sk",
  status: { statusId: "1" },
  displayFrontend: "1",
  name: "Test",
  zip: "080 01",
  id: "42",
};
test("Slovak pickup lists are separate and COD is charged once", () => {
  const points = skPoints([
    point,
    { ...point, country: "cz" },
    { ...point, displayFrontend: "0" },
    { ...point, id: 43, codAllowed: "0" },
  ]);
  assert.equal(points.length, 2);
  const config = {
    personal: { fee: 0, collection: 0 },
    courier: { fee: 492, collection: 200 },
    zbox: { fee: 369, collection: 200 },
    transfer: false,
    points,
    locations: [{ id: "d", label: "Po dohode" }],
    recipientRequired: true,
  };
  const quote = (delivery, point) =>
    shippingQuote(config, {
      ...buyer,
      delivery,
      point,
      address: { street: "Test", zip: "08001", city: "Prešov" },
      deliveryFee: 1,
      paymentFee: 1,
    });
  assert.equal(quote("personal", "42"), undefined);
  assert.equal(quote("zbox", "d"), undefined);
  assert.equal(quote("zbox", "43"), undefined);
  for (const [delivery, id, total] of [
    ["personal", "d", 0],
    ["zbox", "42", 569],
    ["courier", "", 692],
  ]) {
    const q = quote(delivery, id);
    assert.equal(q.deliveryFee + q.paymentFee, total);
  }
});
test("Packeta claims a paid transfer or confirmed COD only once, including lost responses", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  const env = {
    DB: db,
    PIXEA_ENVIRONMENT: "production",
    PACKETA_API_PASSWORD: "test&",
    PACKETA_API_KEY: "test-key",
  };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, { body }) => {
    calls.push(body);
    if (body.includes("<cod>12.34</cod>")) throw Error("timeout");
    return new Response(
      "<response><status>ok</status><result><barcode>Z1234567890</barcode></result></response>",
    );
  });
  for (const [id, payment, paid, status, delivery] of [
    ["1", "transfer", 1, "new", "zbox"],
    ["2", "collection", 0, "processed", "zbox"],
    ["3", "transfer", 0, "new", "zbox"],
    ["4", "collection", 0, "new", "zbox"],
    ["5", "transfer", 1, "new", "courier"],
    ["6", "transfer", 1, "new", "personal"],
    ["7", "transfer", 1, "delivered", "zbox"],
  ]) {
    await db
      .prepare(
        `INSERT INTO "order"(id,reference,total,snapshot,email,phone,created,paid,status,settledCents) VALUES(?,?,1234,?,?,?,'2026-01-01',?,?,?)`,
      )
      .bind(
        id,
        id,
        JSON.stringify({
          total: 1234,
          checkout: { ...buyer, delivery, payment, point: "42" },
        }),
        buyer.email,
        buyer.phone,
        paid,
        status,
        paid ? 1234 : null,
      )
      .run();
  }
  await runPacketa({ ...env, PIXEA_ENVIRONMENT: "preview" });
  assert.equal(calls.length, 0);
  await Promise.all([runPacketa(env), runPacketa(env)]);
  await runPacketa(env);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((body) => body.includes("<eshop>pixea</eshop>")));
  assert.ok(
    calls.every((s) => s.includes("test&amp;") && s.includes("+421900111222")),
  );
  assert.deepEqual(
    (
      await db
        .prepare(
          "SELECT orderId,state,barcode FROM packetaDraft ORDER BY orderId",
        )
        .all()
    ).results,
    [
      { orderId: "1", state: "created", barcode: "Z1234567890" },
      { orderId: "2", state: "review", barcode: null },
    ],
  );
});

test("operator check validates fresh feeds and credentials without registering a packet", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  const methods = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (!options.body) return Response.json([point]);
    methods.push(options.body.split(">")[0]);
    assert.ok(!options.body.includes("<cod>"));
    if (methods.length === 6 || methods.length === 7)
      return new Response(
        "<response><fault>PacketAttributesFault</fault><detail><name><![CDATA[user_id]]></name></detail></response>",
      );
    if (methods.length === 3)
      return new Response(
        "<response><fault>PacketAttributesFault</fault><detail><name>email</name><fault>private</fault></detail></response>",
      );
    return new Response("<response><status>ok</status></response>");
  });
  const env = {
    DB: db,
    PIXEA_ENVIRONMENT: "production",
    PACKETA_API_KEY: "key",
    PACKETA_API_PASSWORD: "password",
  };
  await db
    .prepare("INSERT INTO packetaCheck(id,state) VALUES(1,'requested')")
    .run();
  await runPacketa(env);
  await runPacketa(env);
  assert.deepEqual(methods, [
    "<packetAttributesValid",
    "<packetAttributesValid",
  ]);
  assert.deepEqual(
    await db.prepare("SELECT state,branches,boxes FROM packetaCheck").first(),
    { state: "valid", branches: 1, boxes: 1 },
  );
  await db.prepare("UPDATE packetaCheck SET state='requested'").run();
  await runPacketa(env);
  assert.equal(
    await db.prepare("SELECT state FROM packetaCheck").first("state"),
    "branch:email,box:valid,sender:valid",
  );
  assert.equal(methods.at(-1), "<senderGetReturnRouting");
  await db.prepare("UPDATE packetaCheck SET state='requested'").run();
  await runPacketa(env);
  assert.equal(
    await db.prepare("SELECT state FROM packetaCheck").first("state"),
    "branch:user_id,box:user_id,sender:valid",
  );
});

test("the deployed Worker runtime accepts Packeta requests and refuses redirects", async (t) => {
  const { Miniflare, convertV4MiniflareOptions, Response } =
    await import("miniflare");
  const { build } = await import("esbuild");
  const { readFileSync } = await import("node:fs");
  const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
  const bundle = await build({
    stdin: {
      contents: `import {packetaPoints} from "./src/shop/packeta.ts";
 export default {async fetch(){return Response.json(await packetaPoints("synthetic"))}}`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: "esm",
    write: false,
  });
  const urls = [];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: bundle.outputFiles[0].text,
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      outboundService: async (request) => {
        urls.push(request.url);
        return request.url.includes("/box/")
          ? Response.redirect("https://redirect.invalid/")
          : Response.json([{ ...point, country: "SK" }]);
      },
    }),
  );
  t.after(() => mf.dispose());
  const response = await mf.dispatchFetch("https://test.invalid/");
  assert.equal((await response.json()).length, 1);
  assert.equal(urls.length, 2);
});
