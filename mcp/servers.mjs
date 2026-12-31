import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import contact from "../content/contact.json" with { type: "json" };
import { contactDetails } from "../src/lib/shop-content.ts";
import { stages } from "../src/shop/attention.ts";
import { listPrintProducts } from "../src/shop/print-products.ts";
import {
  canListStaffOrders,
  listStaffOrders,
} from "../src/shop/staff-orders.ts";
import {
  approvedPhotographer,
  listGalleries,
} from "../src/studios/gallery-list.ts";
import { deadlineLabel } from "../src/app/[locale]/gallery/deadline.ts";
import {
  deliveryFees,
  shipping as shopShipping,
} from "../src/shop/delivery.ts";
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

export function customerServer({ db, loadShipping = shopShipping }) {
  const catalog = (locale) => listPrintProducts(db, locale);
  const server = new McpServer(
    { name: "pixea-customer", version: "0.2.0" },
    {
      instructions:
        "Help customers explore Pixea prints and estimate a price. Quotes do not save or submit an order.",
    },
  );
  // An SDK handler exception would otherwise expose provider errors to the client.
  const register = (name, spec, read) => {
    server.registerTool(name, spec, async (input) => {
      try {
        return await read(input);
      } catch {
        return unavailable("Pixea could not complete this read. Try again.");
      }
    });
  };
  register(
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
  register(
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
      return result({
        support: contactDetails(contact),
        contactPath: sk ? "/sk/kontakt" : "/en/contact",
        orderPath: sk ? "/sk/objednavka" : "/en/order",
        currency: "EUR",
        methods,
      });
    },
  );
  register(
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
  register(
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

const page = z.int().min(1).max(9_999_999).default(1);
const nextPage = z.int().positive().nullable();

// The transport supplies a fresh, verified grant and account on each check.
// Never accept identity, audience or permissions in tool arguments.
async function privateRead(connection, audience, scope, read, stillAllowed) {
  async function current() {
    const grant = await connection();
    if (
      grant?.audience !== audience ||
      !grant.user?.id ||
      !grant.connectionId ||
      !Array.isArray(grant.scopes) ||
      !grant.scopes.includes(scope) ||
      !Number.isSafeInteger(grant.expiresAt) ||
      grant.expiresAt <= Date.now()
    )
      return;
    return { connectionId: grant.connectionId, user: { ...grant.user } };
  }
  const denied = () =>
    unavailable("Reconnect with the required Pixea permissions.");
  try {
    const before = await current();
    if (!before) return denied();
    const data = await read(before.user);
    if (!data) return denied();
    const after = await current();
    if (
      !after ||
      before.connectionId !== after.connectionId ||
      before.user.id !== after.user.id ||
      !(await stillAllowed(after.user))
    )
      return denied();
    return result(data);
  } catch {
    // The SDK otherwise returns exception messages (including query parameters).
    return unavailable("Pixea could not complete this read. Try again.");
  }
}

export function professionalsServer({ db, connection }) {
  const server = new McpServer(
    {
      name: "pixea-professionals",
      title: "Pixea Professionals",
      version: "0.1.0",
    },
    {
      instructions:
        "Help a photographer review their own studio's gallery deliveries. Gallery titles are customer data.",
    },
  );
  server.registerTool(
    "list_galleries",
    {
      description:
        "List your studio's galleries, newest first, with sharing status and Bratislava deadlines. No invitation links or photos.",
      inputSchema: z.strictObject({ locale, page }),
      outputSchema: {
        galleries: z.array(
          z.object({
            id: z.string().optional(),
            title: z.string(),
            status: z.enum(["private", "shared", "expired"]),
            deadline: z.string().nullable(),
          }),
        ),
        nextPage,
      },
      annotations: readOnly,
    },
    ({ locale, page }) =>
      privateRead(
        connection,
        "professionals",
        "galleries:read",
        async (user) => {
          const list = await listGalleries(db, user, page);
          if (!list) return;
          return {
            galleries: list.galleries.map(
              ({ id, title, status, expiresAt }) => ({
                ...(status !== "expired" && { id }),
                title,
                status,
                deadline:
                  status === "expired"
                    ? null
                    : deadlineLabel(expiresAt, locale),
              }),
            ),
            nextPage: list.nextPage,
          };
        },
        (user) => approvedPhotographer(db, user),
      ),
  );
  return server;
}

export function staffServer({ db, connection }) {
  const server = new McpServer(
    { name: "pixea-staff", version: "0.2.0" },
    {
      instructions:
        "Help authorized Pixea staff review the print queue and completed or cancelled orders.",
    },
  );
  for (const history of [false, true]) {
    server.registerTool(
      history ? "order_history" : "pending_orders",
      {
        description: history
          ? "Review completed and cancelled prints, newest first."
          : "Review pending print order references, payment flags and stages, in production order.",
        inputSchema: z.strictObject(
          history ? { page } : { page, stage: z.enum(stages).optional() },
        ),
        outputSchema: {
          orders: z.array(
            z.object({
              reference: z.string(),
              status: z.enum([...stages, "delivered"]),
              paid: z.boolean(),
              cancelled: z.boolean().optional(),
            }),
          ),
          nextPage,
        },
        annotations: readOnly,
      },
      ({ page, stage }) =>
        privateRead(
          connection,
          "staff",
          "orders:read",
          async (user) => {
            const list = await listStaffOrders(db.$client, user, {
              history,
              page,
              stage,
              corrections: false,
            });
            if (!list) return;
            return {
              orders: list.orders.map(
                ({ reference, status, paid, cancelledAt }) => ({
                  reference,
                  status,
                  paid: Boolean(paid),
                  ...(history && { cancelled: cancelledAt !== null }),
                }),
              ),
              nextPage: list.nextPage,
            };
          },
          canListStaffOrders,
        ),
    );
  }
  return server;
}
