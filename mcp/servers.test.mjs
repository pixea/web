import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { customerServer, staffServer } from "./servers.mjs";
import { shippingQuote } from "../src/shop/delivery.ts";
import { quoteItem } from "../src/utils/pricing.ts";

const print = {
  status: "active",
  id: "a",
  name: { en: "Photo", sk: "Fotografia" },
  slug: { en: "photo", sk: "foto" },
  size: { options: [{ dimensions: [100, 150] }] },
  files: { piecePerFile: true, max: 4 },
  pricing: { formula: "files.totalPieces * 0.21" },
  configuration: [],
  privateNote: "never displayed",
};

async function connect(t, server) {
  const client = new Client({ name: "fixture", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  await client.connect(a);
  t.after(async () => {
    await client.close();
    await server.close();
  });
  return client;
}
test("a customer can discover a print and get the same seven-print quote as the UI", async (t) => {
  const client = await connect(
    t,
    customerServer(async () => [print, { ...print, status: "draft" }]),
  );
  const names = (await client.listTools()).tools.map((t) => t.name);
  assert.deepEqual(names.sort(), [
    "find_pickup_points",
    "list_products",
    "quote_prints",
    "shop_information",
  ]);
  for (const locale of ["sk", "en"]) {
    const products = await client.callTool({
      name: "list_products",
      arguments: { locale },
    });
    assert.doesNotMatch(
      JSON.stringify(products),
      /pricing|formula|privateNote|never displayed/,
    );
    assert.equal(products.structuredContent.products.length, 1);
    const item = products.structuredContent.products[0];
    assert.equal(item.name, print.name[locale]);
    const input = {
      locale,
      slug: item.slug,
      dimensions: item.sizes[0],
      copies: [4, 3],
    };
    const quote = await client.callTool({
      name: "quote_prints",
      arguments: input,
    });
    const ui = quoteItem(print, {
      id: "test",
      productId: "a",
      files: {
        pieces: 1,
        items: [
          { id: "1", pieces: 4 },
          { id: "2", pieces: 3 },
        ],
      },
    });
    assert.equal(ui.cents, 147);
    assert.deepEqual(quote.structuredContent, {
      quantity: 7,
      cents: ui.cents,
      currency: "EUR",
    });
    const bad = await client.callTool({
      name: "quote_prints",
      arguments: { ...input, dimensions: [42, 42] },
    });
    assert.ok(bad.isError);
  }
  assert.ok(
    (await client.callTool({ name: "pending_orders", arguments: {} })).isError,
  );
});
test("staff authorization is checked on each call and revocation prevents further reads", async (t) => {
  let active = true,
    reads = 0;
  const client = await connect(
    t,
    staffServer({
      authorize: async () => active,
      pending: async () => {
        reads++;
        return [
          {
            reference: "0000000123",
            status: "new",
            paid: false,
            email: "test@example.invalid",
            files: ["one.jpg"],
          },
        ];
      },
    }),
  );
  const read = () => client.callTool({ name: "pending_orders", arguments: {} });
  assert.deepEqual((await read()).structuredContent.orders, [
    { reference: "0000000123", status: "new", paid: false },
  ]);
  active = false;
  assert.ok((await read()).isError);
  assert.equal(reads, 1);
});

import { readdirSync } from "node:fs";
import { coverage, verifyCoverage } from "./coverage.mjs";

test("each UI route has a role, and mapping or server drift fails review", async (t) => {
  const routes = readdirSync(new URL("../src/app/", import.meta.url), {
    recursive: true,
  })
    .filter((p) => p.endsWith("/page.tsx") && !p.includes("[...missing]"))
    .map((p) => p.replace(/^\[locale\]\//, "").replace(/\/?page\.tsx$/, ""));
  const customer = await connect(
    t,
    customerServer(async () => []),
  );
  const staff = await connect(
    t,
    staffServer({ authorize: async () => false, pending: async () => [] }),
  );
  const names = async (c) => (await c.listTools()).tools.map((x) => x.name);
  const tools = { customer: await names(customer), staff: await names(staff) };
  verifyCoverage(routes, tools);
  assert.throws(
    () => verifyCoverage(routes, tools, coverage.slice(1)),
    /Unmapped/,
  );
  assert.throws(
    () => verifyCoverage(routes, { ...tools, staff: [] }),
    /Missing staff/,
  );
});

test("delivery choices and searchable destinations match checkout without exposing settings", async (t) => {
  const settings = {
    transfer: true,
    courier: { fee: 390 },
    zbox: { fee: 210, collection: 0 },
    points: Array.from({ length: 21 }, (_, i) => ({
      id: String(i),
      label: "Žilina, Hlavná " + (i + 1) + ", 010 01",
      private: "staff only",
    })),
    suggestions: [{ street: "never shown" }],
    internal: "staff only",
  };
  const client = await connect(
    t,
    customerServer(
      async () => [print],
      async () => settings,
    ),
  );
  const read = (name, args) => client.callTool({ name, arguments: args });
  for (const locale of ["sk", "en"]) {
    const info = await read("shop_information", { locale });
    assert.doesNotMatch(JSON.stringify(info), /staff only|never shown|Hlavná/);
    const { support, contactPath, orderPath, methods } = info.structuredContent;
    assert.deepEqual(support, {
      email: "info@pixea.sk",
      phone: "+421 917 689 801",
    });
    assert.equal(contactPath, locale === "sk" ? "/sk/kontakt" : "/en/contact");
    assert.equal(orderPath, locale === "sk" ? "/sk/objednavka" : "/en/order");
    assert.deepEqual(methods, [
      {
        delivery: "zbox",
        payment: "transfer",
        deliveryFee: 210,
        paymentFee: 0,
      },
      {
        delivery: "zbox",
        payment: "collection",
        deliveryFee: 210,
        paymentFee: 0,
      },
      {
        delivery: "courier",
        payment: "transfer",
        deliveryFee: 390,
        paymentFee: 0,
      },
    ]);
  }
  const query = "01001 zilina hlavna";
  const first = await read("find_pickup_points", { query });
  assert.equal(first.structuredContent.points.length, 20);
  assert.equal(first.structuredContent.nextOffset, 20);
  assert.doesNotMatch(JSON.stringify(first), /staff only|never shown/);
  const last = await read("find_pickup_points", { query, offset: 20 });
  assert.deepEqual(last.structuredContent, {
    points: [{ id: "20", label: settings.points[20].label }],
    nextOffset: null,
  });
  const shipping = { delivery: "zbox", payment: "collection", point: "20" };
  const input = {
    locale: "sk",
    slug: "foto",
    dimensions: [100, 150],
    copies: [4, 3],
    shipping,
  };
  const ui = shippingQuote(settings, {
    ...shipping,
    email: "test@example.invalid",
    phone: "+421912345678",
  });
  const quote = await read("quote_prints", input);
  assert.deepEqual(quote.structuredContent, {
    quantity: 7,
    cents: 147,
    currency: "EUR",
    deliveryFee: ui.deliveryFee,
    paymentFee: ui.paymentFee,
    total: 147 + ui.deliveryFee + ui.paymentFee,
    destination: ui.destination,
  });
  const courier = { delivery: "courier", payment: "transfer" };
  assert.equal(
    (await read("quote_prints", { ...input, shipping: courier }))
      .structuredContent.total,
    537,
  );
  for (const invalid of [
    { ...courier, payment: "collection" },
    { ...courier, point: "20" },
    { delivery: "zbox", payment: "transfer" },
  ]) {
    assert.ok(
      (await read("quote_prints", { ...input, shipping: invalid })).isError,
    );
  }
  settings.points.pop();
  assert.ok((await read("quote_prints", input)).isError);
  settings.transfer = false;
  assert.ok(
    (await read("quote_prints", { ...input, shipping: courier })).isError,
  );
});

test("sets count once and remain quotable when orders are paused", async (t) => {
  const set = {
    ...print,
    files: { min: 2, max: 2, piecePerFile: false },
    pricing: { formula: "files.pieces * 4.25" },
  };
  const client = await connect(
    t,
    customerServer(async () => [set]),
  );
  const input = {
    locale: "en",
    slug: "photo",
    dimensions: [100, 150],
    copies: [3, 3],
  };
  const quote = (overrides) =>
    client.callTool({
      name: "quote_prints",
      arguments: { ...input, ...overrides },
    });
  assert.deepEqual((await quote()).structuredContent, {
    quantity: 3,
    cents: 1275,
    currency: "EUR",
  });
  for (const copies of [[3, 2], [3], [1, 1, 1]])
    assert.ok((await quote({ copies })).isError);
  assert.ok(
    (await quote({ shipping: { delivery: "courier", payment: "transfer" } }))
      .isError,
  );
  assert.deepEqual(
    (
      await client.callTool({
        name: "shop_information",
        arguments: { locale: "sk" },
      })
    ).structuredContent.methods,
    [],
  );
  assert.ok(
    (
      await client.callTool({
        name: "find_pickup_points",
        arguments: { query: "Zilina" },
      })
    ).isError,
  );
});

test("only the chosen staff stage is returned and mid-read revocation withholds the result", async (t) => {
  let active = true,
    revoke = false,
    reads = 0;
  const client = await connect(
    t,
    staffServer({
      authorize: async () => active,
      pending: async ({ stage }) => {
        assert.equal(stage, "processed");
        reads++;
        if (revoke) active = false;
        return [
          { reference: "123", status: "new", paid: false },
          {
            reference: "456",
            status: "processed",
            paid: true,
            email: "never shown",
          },
        ];
      },
    }),
  );
  const read = (stage) =>
    client.callTool({ name: "pending_orders", arguments: { stage } });
  assert.deepEqual((await read("processed")).structuredContent.orders, [
    { reference: "456", status: "processed", paid: true },
  ]);
  assert.ok((await read("delivered")).isError);
  revoke = true;
  const denied = await read("processed");
  assert.ok(denied.isError);
  assert.doesNotMatch(JSON.stringify(denied), /123|456|never shown/);
  assert.ok((await read("processed")).isError);
  assert.equal(reads, 2);
});
