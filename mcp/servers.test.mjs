import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { customerServer, staffServer } from "./servers.mjs";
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
  assert.deepEqual(names.sort(), ["list_products", "quote_prints"]);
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
