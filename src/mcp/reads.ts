// These definitions also run in the standalone Node SDK demo. Keep this
// module independent of request globals, Next routes and Worker bindings.
import { z } from "zod";
import { copyCountSchema, orderItemSchema } from "../db/validation.ts";
import { stages } from "../shop/sequence.ts";
import { deliveryFees } from "../shop/delivery.ts";
import { indexPoints, matchPoints } from "../shop/locations.ts";
import { quoteItem } from "../utils/pricing.ts";
import type { Product } from "../db/schema";
import type { Shipping } from "../shop/model";
import type { Locales } from "../i18n/locales";

const locale = z.enum(["en", "sk"]).optional();
const page = z.int().min(1).max(9999999).default(1);
const payment = z.enum(["collection", "transfer"]);
const quote = z.strictObject({
  locale,
  productId: z.string().trim().min(1).max(128).optional(),
  slug: z.string().min(1).max(130).optional(),
  dimensions: z.array(z.number().positive()).length(2),
  copies: z.array(copyCountSchema).min(1).max(500),
  configuration: orderItemSchema.shape.configuration.default([]),
  shipping: z
    .discriminatedUnion("delivery", [
      z.strictObject({ delivery: z.literal("courier"), payment }),
      z.strictObject({
        delivery: z.enum(["zbox", "personal"]),
        payment,
        point: z.string().min(1).max(160),
      }),
    ])
    .optional(),
});
export const reads = {
  list_products: {
    description:
      "Available print products. Use productId for uploads. Sizes in millimetres.",
    inputSchema: z.strictObject({ locale, page }),
  },
  shop_information: {
    description:
      "Public support details and delivery and payment fees in euro cents.",
    inputSchema: z.strictObject({ locale }),
  },
  find_pickup_points: {
    description:
      "Find available pickup points by street, town or postcode. Use the returned ID when quoting.",
    inputSchema: z.strictObject({
      query: z.string().max(120),
      page,
      offset: z.int().nonnegative().optional(),
    }),
  },
  quote_prints: {
    description:
      "Estimate a print line in euro cents by productId or localized slug. Repeat the copy count for every photo of a set. Account prices and rewards apply at cart review.",
    inputSchema: quote,
  },
  list_galleries: {
    description: "List your own private, shared and expired galleries.",
    inputSchema: z.strictObject({ locale, page }),
  },
  pending_orders: {
    description: "List pending print jobs in production order.",
    inputSchema: z.strictObject({ page, stage: z.enum(stages).optional() }),
  },
  order_history: {
    description: "List delivered and cancelled jobs, newest first.",
    inputSchema: z.strictObject({ page }),
  },
};

export function methods(config?: Shipping) {
  const options = [];
  if (config)
    for (const delivery of ["personal", "zbox", "courier"] as const) {
      if (delivery === "zbox" && !config.points.length) continue;
      for (const payment of ["transfer", "collection"] as const) {
        const fees = deliveryFees(config, delivery, payment);
        if (fees) options.push({ delivery, payment, ...fees });
      }
    }
  return options;
}

export function pickup(
  config: Shipping | undefined,
  input: z.infer<typeof reads.find_pickup_points.inputSchema>,
) {
  if (!config?.zbox || !config.points.length) return;
  const matches = matchPoints(indexPoints(config.points), input.query);
  const offset = input.offset ?? (input.page - 1) * 20;
  const points = matches
    .slice(offset, offset + 20)
    .map(({ id, label }) => ({ id, label }));
  return {
    points,
    nextOffset:
      offset + points.length < matches.length ? offset + points.length : null,
  };
}

export function estimate(
  products: Product[],
  locale: Locales,
  input: z.infer<typeof quote>,
  config?: Shipping,
) {
  const {
    slug,
    productId,
    copies,
    configuration,
    dimensions,
    shipping: s,
  } = input;
  const product = products.find(
    (p) =>
      (productId ? p.id === productId : !!slug) &&
      (!slug || p.slug[locale] === slug),
  );
  if (!product)
    return { error: "Choose an available product from list_products." };
  const set = product.files.piecePerFile === false;
  if (set && copies.some((n) => n !== copies[0]))
    return { error: "Use the same set count for every photo." };
  if (new Set(configuration.map((c) => c.id)).size !== configuration.length)
    return { error: "Choose each option once." };
  const q = quoteItem(product, {
    id: "quote",
    productId: product.id,
    size: { dimensions: [dimensions[0], dimensions[1]] },
    configuration,
    files: {
      pieces: set ? copies[0] : 1,
      items: copies.map((pieces, i) => ({
        id: String(i),
        pieces,
        name: "estimate",
        size: 1,
        s3Key: "",
        hasThumbnail: false,
      })),
    },
  });
  if (!q.ok) return { error: "Check " + q.error + "." };
  const base = { quantity: q.quantity, cents: q.cents, currency: "EUR" };
  const label = product.name[locale];
  if (!s) return { label, set, quote: base };
  const fees = config && deliveryFees(config, s.delivery, s.payment);
  if (!fees) return { error: "Choose an available delivery and payment pair." };
  const point =
    s.delivery !== "courier"
      ? (s.delivery === "personal" ? config?.locations : config?.points)?.find(
          (p) => p.id === s.point,
        )
      : undefined;
  if (
    s.delivery !== "courier" &&
    (!point || (s.payment === "collection" && point.noCod))
  )
    return { error: "Choose an available pickup point." };
  const total = q.cents + fees.deliveryFee + fees.paymentFee;
  if (!Number.isSafeInteger(total) || total > 2147483647)
    return { error: "Choose a smaller quantity." };
  return {
    label,
    set,
    quote: {
      ...base,
      ...fees,
      total,
      ...(point ? { destination: point.label } : {}),
    },
  };
}
