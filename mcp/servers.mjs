import { toolError as unavailable } from "../src/mcp/outcome.ts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { loadShop } from "../src/lib/shop-details.ts";
import { sequence } from "../src/shop/sequence.ts";
import { listPrintProducts } from "../src/shop/print-products.ts";
import {
  canListStaffOrders,
  listStaffOrders,
} from "../src/shop/staff-orders.ts";
import {
  approvedPhotographer,
  listGalleries,
} from "../src/studios/gallery-list.ts";
import { deadlineLabel } from "../src/studios/deadline.ts";
import { shipping as shopShipping } from "../src/shop/delivery.ts";
import { reads, estimate, methods, pickup } from "../src/mcp/reads.ts";
const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
};
const result = (data) => ({
  content: [{ type: "text", text: JSON.stringify(data) }],
  structuredContent: data,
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
  const register = (name, read) => {
    server.registerTool(
      name,
      { ...reads[name], annotations: readOnly },
      async (input) => {
        try {
          return await read(input);
        } catch {
          return unavailable("Pixea could not complete this read. Try again.");
        }
      },
    );
  };
  register("list_products", async ({ locale = "en", page }) => {
    const rows = await catalog(locale);
    return result({
      nextPage: rows.length > page * 25 ? page + 1 : null,
      products: rows.slice((page - 1) * 25, page * 25).map((product) => ({
        productId: product.id,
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
    });
  });
  register("shop_information", async ({ locale = "en" }) => {
    const config = await loadShipping();
    const sk = locale === "sk";
    const { email, phone } = await loadShop(db.$client);
    return result({
      support: { email, phone },
      contactPath: sk ? "/sk/kontakt" : "/en/contact",
      orderPath: sk ? "/sk/objednavka" : "/en/order",
      currency: "EUR",
      methods: methods(config),
    });
  });
  register("find_pickup_points", async (input) => {
    const data = pickup(await loadShipping(), input);
    return data
      ? result(data)
      : unavailable("No pickup points are available. Check shop_information.");
  });
  register("quote_prints", async (input) => {
    const locale = input.locale ?? "en";
    const q = estimate(
      await catalog(locale),
      locale,
      input,
      input.shipping ? await loadShipping() : undefined,
    );
    return q.quote ? result(q.quote) : unavailable(q.error);
  });
  return server;
}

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
      ...reads.list_galleries,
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
    ({ locale = "en", page }) =>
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
        ...reads[history ? "order_history" : "pending_orders"],
        outputSchema: {
          orders: z.array(
            z.object({
              reference: z.string(),
              status: z.enum(sequence),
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
