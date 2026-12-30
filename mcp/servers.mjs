import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { defaults } from "../src/lib/shop-details.ts";
import { deliveryFees } from "../src/shop/delivery.ts";
import { indexPoints, matchPoints } from "../src/shop/locations.ts";
import { quoteItem } from "../src/utils/pricing.ts";

const locale = z.enum(["sk", "en"]);
const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
};
const result = (data) => ({
  content: [{ type: "text", text: JSON.stringify(data) }],
  structuredContent: data,
});
const unavailable = (message) => ({
  content: [{ type: "text", text: message }],
  isError: true,
});

export function customerServer(
  loadCatalog,
  loadShipping = async () => undefined,
  loadDetails = async () => defaults,
) {
  const catalog = async (locale) =>
    (await loadCatalog(locale)).filter(
      (p) =>
        p.status === "active" &&
        p.name[locale]?.trim() &&
        /^[a-z0-9][a-z0-9_-]*$/i.test(p.slug[locale] ?? "") &&
        p.size.options?.length &&
        p.size.options.every(
          ({ dimensions }) =>
            dimensions?.length === 2 &&
            dimensions.every((v) => Number.isFinite(v) && v > 0),
        ) &&
        p.pricing.formula?.trim(),
    );
  const server = new McpServer({ name: "pixea-customer", version: "0.1.0" });
  server.registerTool(
    "list_products",
    {
      description:
        "List available prints, dimensions in millimetres and file limits.",
      inputSchema: { locale },
      annotations: readOnly,
    },
    async ({ locale }) =>
      result({
        products: (await catalog(locale)).map((product) => ({
          slug: product.slug[locale],
          name: product.name[locale],
          path:
            "/" +
            locale +
            (locale === "sk" ? "/produkt/" : "/product/") +
            product.slug[locale],
          sizes: product.size.options.map((o) => o.dimensions),
          perPhoto: product.files.piecePerFile !== false,
          min: product.files.min ?? 1,
          max: product.files.max ?? null,
          choices: product.configuration.map((c) => ({
            id: c.id,
            name: c.name[locale],
            required: c.required,
            options: c.options?.map((o) => ({
              id: o.id,
              name: o.name[locale],
            })),
          })),
        })),
      }),
  );
  server.registerTool(
    "shop_information",
    {
      description:
        "Get public support details and configured delivery and payment fees in euro cents. A paused checkout has no methods.",
      inputSchema: { locale },
      annotations: readOnly,
    },
    async ({ locale }) => {
      const config = await loadShipping();
      const methods = [];
      if (config) {
        for (const delivery of ["zbox", "courier"]) {
          if (delivery === "zbox" && !config.points.length) continue;
          for (const payment of ["transfer", "collection"]) {
            const fees = deliveryFees(config, delivery, payment);
            if (fees) methods.push({ delivery, payment, ...fees });
          }
        }
      }
      const sk = locale === "sk";
      const { email, phone } = await loadDetails();
      return result({
        support: { email, phone },
        contactPath: sk ? "/sk/kontakt" : "/en/contact",
        orderPath: sk ? "/sk/objednavka" : "/en/order",
        currency: "EUR",
        methods,
      });
    },
  );
  server.registerTool(
    "find_pickup_points",
    {
      description:
        "Find available Z-BOXes by town, street or postcode. Use the returned ID and confirm it with the customer before quoting.",
      inputSchema: {
        query: z.string().trim().min(1).max(100),
        offset: z.int().nonnegative().default(0),
      },
      annotations: readOnly,
    },
    async ({ query, offset }) => {
      const config = await loadShipping();
      if (!config?.zbox || !config.points.length)
        return unavailable(
          "No pickup points are available. Check shop_information.",
        );
      const found = matchPoints(indexPoints(config.points), query);
      const points = found
        .slice(offset, offset + 20)
        .map(({ id, label }) => ({ id, label }));
      return result({
        points,
        nextOffset:
          offset + points.length < found.length ? offset + points.length : null,
      });
    },
  );
  server.registerTool(
    "quote_prints",
    {
      description:
        "Quote in euro cents. Give one copy count per photo, repeating the same set count for set products. Optionally add delivery and payment to this single line. No order is saved.",
      inputSchema: {
        locale,
        slug: z.string().min(1).max(130),
        dimensions: z.tuple([z.number().positive(), z.number().positive()]),
        copies: z.array(z.int().positive().max(999)).min(1).max(500),
        shipping: z
          .discriminatedUnion("delivery", [
            z.strictObject({
              delivery: z.literal("courier"),
              payment: z.enum(["transfer", "collection"]),
            }),
            z.strictObject({
              delivery: z.literal("zbox"),
              payment: z.enum(["transfer", "collection"]),
              point: z.string().min(1).max(160),
            }),
          ])
          .optional(),
        configuration: z
          .array(
            z.object({ id: z.string().max(120), value: z.string().max(512) }),
          )
          .max(50)
          .default([]),
      },
      annotations: readOnly,
    },
    async ({ locale, slug, dimensions, copies, configuration, shipping }) => {
      const product = (await catalog(locale)).find(
        (p) => p.slug[locale] === slug,
      );
      if (!product)
        return unavailable("Choose an available product from list_products.");
      const set = product.files.piecePerFile === false;
      if (set && copies.some((n) => n !== copies[0]))
        return unavailable("Use the same set count for every photo.");
      if (new Set(configuration.map((c) => c.id)).size !== configuration.length)
        return unavailable("Choose each option once.");
      const q = quoteItem(product, {
        id: "quote",
        productId: product.id,
        size: { dimensions },
        configuration,
        files: {
          pieces: set ? copies[0] : 1,
          items: copies.map((pieces, i) => ({ id: String(i), pieces })),
        },
      });
      if (!q.ok)
        return unavailable("Check the selected product and " + q.error + ".");
      const quote = { quantity: q.quantity, cents: q.cents, currency: "EUR" };
      if (!shipping) return result(quote);
      const config = await loadShipping();
      const fees =
        config && deliveryFees(config, shipping.delivery, shipping.payment);
      if (!fees)
        return unavailable(
          "Choose an available delivery and payment pair from shop_information.",
        );
      const point =
        shipping.delivery === "zbox"
          ? config.points.find((p) => p.id === shipping.point)
          : undefined;
      if (shipping.delivery === "zbox" && !point)
        return unavailable(
          "Choose an available Z-BOX from find_pickup_points.",
        );
      const total = q.cents + fees.deliveryFee + fees.paymentFee;
      if (!Number.isSafeInteger(total) || total > 2147483647)
        return unavailable("Choose a smaller quantity.");
      return result({
        ...quote,
        ...fees,
        total,
        ...(point ? { destination: point.label } : {}),
      });
    },
  );
  return server;
}

export function staffServer({ authorize, pending }) {
  const server = new McpServer({ name: "pixea-staff", version: "0.1.0" });
  server.registerTool(
    "pending_orders",
    {
      description: "Review pending print order references and stages.",
      inputSchema: {
        stage: z.enum(["new", "processed", "prepared", "delivery"]).optional(),
      },
      annotations: readOnly,
    },
    async ({ stage }) => {
      if (!(await authorize()))
        return unavailable("This connection needs staff access.");
      const rows = await pending({ stage });
      if (!(await authorize()))
        return unavailable("This connection needs staff access.");
      return result({
        orders: rows
          .filter((row) => !stage || row.status === stage)
          .map(({ reference, status, paid }) => ({
            reference,
            status,
            paid,
          })),
      });
    },
  );
  return server;
}
