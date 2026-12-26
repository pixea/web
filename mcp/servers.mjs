import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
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

export function customerServer(loadCatalog) {
  const catalog = async (locale) =>
    (await loadCatalog(locale)).filter(
      (p) =>
        p.status === "active" &&
        p.name[locale]?.trim() &&
        /^[a-z0-9][a-z0-9_-]*$/i.test(p.slug[locale] ?? "") &&
        p.size.options?.length &&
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
    "quote_prints",
    {
      description:
        "Quote a print line in euro cents before delivery. No photos or order are saved.",
      inputSchema: {
        locale,
        slug: z.string().min(1).max(130),
        dimensions: z.tuple([z.number().positive(), z.number().positive()]),
        copies: z.array(z.int().positive()).min(1).max(500),
        configuration: z
          .array(
            z.object({ id: z.string().max(120), value: z.string().max(512) }),
          )
          .max(50)
          .default([]),
      },
      annotations: readOnly,
    },
    async ({ locale, slug, dimensions, copies, configuration }) => {
      const product = (await catalog(locale)).find(
        (p) => p.slug[locale] === slug,
      );
      if (!product || product.files.piecePerFile === false)
        return unavailable(
          "Choose an available per-photo product from list_products.",
        );
      const q = quoteItem(product, {
        id: "quote",
        productId: product.id,
        size: { dimensions },
        configuration,
        files: {
          pieces: 1,
          items: copies.map((pieces, i) => ({ id: String(i), pieces })),
        },
      });
      return q.ok
        ? result({ quantity: q.quantity, cents: q.cents, currency: "EUR" })
        : unavailable("Check the selected product and " + q.error + ".");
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
      inputSchema: {},
      annotations: readOnly,
    },
    async () => {
      if (!(await authorize()))
        return unavailable("This connection needs staff access.");
      const rows = await pending();
      return result({
        orders: rows.map(({ reference, status, paid }) => ({
          reference,
          status,
          paid,
        })),
      });
    },
  );
  return server;
}
