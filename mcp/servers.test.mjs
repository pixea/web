import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test, { after } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  customerServer,
  professionalsServer,
  staffServer,
} from "./servers.mjs";
import { shippingQuote } from "../src/shop/delivery.ts";
import { quoteItem } from "../src/utils/pricing.ts";
import { coverage, verifyCoverage } from "./coverage.mjs";
import { sampleShop, sampleGrant, print } from "./sample.mjs";
import { listPrintProducts } from "../src/shop/print-products.ts";
import { listStaffOrders } from "../src/shop/staff-orders.ts";
import { listGalleries } from "../src/studios/gallery-list.ts";
import { deadlineLabel } from "../src/studios/deadline.ts";
import { products } from "../src/db/schema.ts";

const { db, close } = await sampleShop();
after(close);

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
  const client = await connect(t, customerServer({ db }));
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
    const [available] = await listPrintProducts(db, locale);
    assert.equal(item.name, available.name[locale]);
    assert.deepEqual(
      item.sizes,
      available.size.options.map((o) => o.dimensions),
    );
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
    const byId = await client.callTool({
      name: "quote_prints",
      arguments: { ...input, slug: undefined, productId: available.id },
    });
    assert.deepEqual(byId.structuredContent, quote.structuredContent);
    const mismatch = await client.callTool({
      name: "quote_prints",
      arguments: { ...input, productId: "different" },
    });
    assert.equal(mismatch.isError, true);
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
test("the private queue and history match the web pages and stop on revocation", async (t) => {
  let grant = sampleGrant("staff");
  const client = await connect(
    t,
    staffServer({ db, connection: async () => grant }),
  );
  for (const history of [false, true]) {
    const name = history ? "order_history" : "pending_orders";
    const web = await listStaffOrders(db.$client, grant.user, {
      page: 1,
      history,
      corrections: false,
    });
    const output = await client.callTool({ name, arguments: {} });
    assert.equal(web.orders.length, 2);
    assert.deepEqual(output.structuredContent, {
      orders: web.orders.map(({ reference, paid, status, cancelledAt }) => ({
        reference,
        status,
        paid: Boolean(paid),
        ...(history && { cancelled: cancelledAt !== null }),
      })),
      nextPage: null,
    });
    assert.doesNotMatch(
      JSON.stringify(output),
      /email|example.invalid|order-|snapshot/,
    );
  }
  const read = (stage) =>
    client.callTool({ name: "pending_orders", arguments: { stage } });
  assert.deepEqual((await read("processed")).structuredContent.orders, [
    { reference: "0000000124", status: "processed", paid: true },
  ]);
  assert.ok((await read("delivered")).isError);
  grant = null;
  assert.ok((await read("new")).isError);
});

test("discovery and direct calls stay on the correct server, and CI detects drift", async (t) => {
  const routes = readdirSync(new URL("../src/app/", import.meta.url), {
    recursive: true,
  })
    .filter((p) => p.endsWith("/page.tsx") && !p.includes("[...missing]"))
    .map((p) =>
      p
        .replace(/^(?:\([^)]+\)\/)*\[locale\]\//, "")
        .replace(/\/?page\.tsx$/, ""),
    );
  const clients = {
    customer: await connect(t, customerServer({ db })),
    professionals: await connect(
      t,
      professionalsServer({
        db,
        connection: async () => sampleGrant("professionals"),
      }),
    ),
    staff: await connect(
      t,
      staffServer({ db, connection: async () => sampleGrant("staff") }),
    ),
  };
  const tools = {};
  for (const [audience, client] of Object.entries(clients)) {
    const found = (await client.listTools()).tools;
    tools[audience] = found.map((tool) => tool.name).sort();
    assert.ok(found.every((tool) => tool.annotations.readOnlyHint));
  }
  assert.deepEqual(tools.professionals, ["list_galleries"]);
  assert.deepEqual(tools.staff, ["order_history", "pending_orders"]);
  for (const [audience, client] of Object.entries(clients)) {
    for (const [other, names] of Object.entries(tools)) {
      if (other === audience) continue;
      for (const name of names) {
        const response = await client.callTool({
          name,
          arguments: { locale: "en" },
        });
        assert.ok(response.isError);
        assert.match(response.content[0].text, /not found/);
      }
    }
  }
  verifyCoverage(routes, tools);
  assert.throws(
    () => verifyCoverage(routes, tools, coverage.slice(1)),
    /Unmapped/,
  );
  assert.throws(
    () => verifyCoverage(routes, { ...tools, staff: [] }),
    /Missing staff/,
  );
  assert.throws(
    () => verifyCoverage(routes, { ...tools, professionals: [] }),
    /Missing professionals/,
  );
  assert.throws(
    () =>
      verifyCoverage(routes, {
        ...tools,
        customer: [...tools.customer, "list_galleries"],
      }),
    /Unmapped customer/,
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
    customerServer({ db, loadShipping: async () => settings }),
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
    id: "set",
    slug: { en: "set", sk: "set" },
    files: { min: 2, max: 2, piecePerFile: false },
    pricing: { formula: "files.pieces * 4.25" },
  };
  await db.insert(products).values(set);
  const client = await connect(
    t,
    customerServer({ db, loadShipping: () => undefined }),
  );
  const input = {
    locale: "en",
    slug: "set",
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

test("approved photographers see only their own gallery list and the same deadlines as the UI", async (t) => {
  for (const id of ["professionals", "other"]) {
    const grant = sampleGrant("professionals", id);
    const client = await connect(
      t,
      professionalsServer({ db, connection: async () => grant }),
    );
    const web = await listGalleries(db, grant.user);
    for (const locale of ["sk", "en"]) {
      const response = await client.callTool({
        name: "list_galleries",
        arguments: { locale },
      });
      assert.doesNotMatch(
        JSON.stringify(response),
        /secret|host|private-logo|example.invalid|photographerId|g3/,
      );
      const list = response.structuredContent.galleries;
      assert.deepEqual(
        list.map((row) => row.title),
        id === "professionals"
          ? ["Winter", "Spring", "Summer"]
          : ["Other studio"],
      );
      assert.deepEqual(
        list.map((row) => row.status),
        web.galleries.map((row) => row.status),
      );
      if (id === "professionals") {
        assert.deepEqual(
          list.map((row) => row.status),
          ["private", "shared", "expired"],
        );
        assert.equal(
          list[1].deadline,
          deadlineLabel(web.galleries[1].expiresAt, locale),
        );
        assert.deepEqual(list[2], {
          title: "Summer",
          status: "expired",
          deadline: null,
        });
      }
    }
    const spoof = await client.callTool({
      name: "list_galleries",
      arguments: { locale: "en", photographerId: "other" },
    });
    assert.ok(spoof.isError);
  }
});

test("an invalid grant or a change during the read withholds private data", async (t) => {
  for (const [audience, create, name, args] of [
    ["professionals", professionalsServer, "list_galleries", { locale: "en" }],
    ["staff", staffServer, "pending_orders", {}],
  ]) {
    const valid = sampleGrant(audience);
    let resolve;
    const client = await connect(
      t,
      create({ db, connection: () => resolve() }),
    );
    const read = async () => {
      const response = await client.callTool({ name, arguments: args });
      assert.ok(response.isError);
      assert.doesNotMatch(
        JSON.stringify(response),
        /Winter|0000000123|internal-detail/,
      );
    };
    for (const grant of [
      null,
      { ...valid, expiresAt: Date.now() - 1 },
      { ...valid, audience: "customer" },
      { ...valid, scopes: [] },
      {
        ...valid,
        user: { id: "unapproved", roles: ["customer"], verified: true },
      },
      {
        ...valid,
        user: { id: "professionals", roles: ["customer"], verified: false },
      },
    ]) {
      resolve = () => grant;
      await read();
    }
    for (const replacement of [
      null,
      { ...valid, connectionId: "changed" },
      { ...valid, user: { ...valid.user, id: "other" } },
      {
        ...valid,
        user: { ...valid.user, roles: ["customer"], verified: false },
      },
    ]) {
      let checks = 0;
      resolve = () => (++checks === 1 ? valid : replacement);
      await read();
      assert.equal(checks, 2);
    }
    resolve = () => {
      throw Error("internal-detail");
    };
    await read();
  }
});

test("gallery pages are bounded and access ends when approval is withdrawn mid-read", async (t) => {
  await db.$client
    .prepare(
      `
    WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<40)
    INSERT INTO gallery (id, photographerId, title)
    SELECT 'extra-'||n, 'other', 'Extra '||n FROM seq
  `,
    )
    .run();
  const grant = sampleGrant("professionals", "other");
  let revoke = false;
  let checks = 0;
  const connection = async () => {
    if (revoke && ++checks === 2) {
      await db.$client
        .prepare(
          "UPDATE user SET roles=json_array('customer') WHERE id='other'",
        )
        .run();
    }
    return grant;
  };
  const client = await connect(t, professionalsServer({ db, connection }));
  const read = (page) =>
    client.callTool({
      name: "list_galleries",
      arguments: { locale: "sk", page },
    });
  const first = (await read(1)).structuredContent;
  const last = (await read(2)).structuredContent;
  assert.equal(first.nextPage, 2);
  assert.equal(last.nextPage, null);
  assert.equal(first.galleries.length, 40);
  assert.equal(last.galleries.length, 1);
  assert.equal(
    new Set([...first.galleries, ...last.galleries].map((row) => row.id)).size,
    41,
  );
  // Revoke between the query and the final permission check.
  revoke = true;
  assert.ok((await read(1)).isError);
  assert.equal(checks, 2);
  revoke = false;
  assert.ok((await read(1)).isError);
});

test("failed public reads withhold internal errors", async (t) => {
  const client = await connect(
    t,
    customerServer({
      db,
      loadShipping: () => {
        throw Error("private provider details");
      },
    }),
  );
  const response = await client.callTool({
    name: "shop_information",
    arguments: { locale: "sk" },
  });
  assert.ok(response.isError);
  assert.doesNotMatch(JSON.stringify(response), /private provider details/);
});

test("staff pagination includes every matching job once and excludes closed orders", async (t) => {
  await db.$client
    .prepare(
      `
    WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<41)
    INSERT INTO "order" (id, reference, status, email, total, snapshot)
    SELECT 'job-'||n, printf('%010d', n), 'delivery', 'private@example.invalid',
      100, '{"checkout":{"payment":"transfer"}}' FROM seq
  `,
    )
    .run();
  const client = await connect(
    t,
    staffServer({ db, connection: async () => sampleGrant("staff") }),
  );
  const list = async (page) =>
    (
      await client.callTool({
        name: "pending_orders",
        arguments: { stage: "delivery", page },
      })
    ).structuredContent;
  const first = await list(1);
  assert.equal(first.nextPage, 2);
  assert.equal(first.orders.length, 40);
  const last = await list(first.nextPage);
  assert.equal(last.orders.length, 1);
  assert.equal(last.nextPage, null);
  const orders = [...first.orders, ...last.orders];
  assert.ok(orders.every((row) => row.status === "delivery"));
  assert.equal(new Set(orders.map((row) => row.reference)).size, 41);
});
