import type { Product } from "@/db/schema";
import type { ProductPayload } from "@/db/validation";
import { quoteItem } from "../../utils/pricing.ts";
import { estimateMaterials, materialVariants } from "../materials.ts";

/* Prices as a table with one price per size, on top of the price formula. */

const perPiece = "files.totalPieces * size.price";
const withOptions =
  "files.totalPieces * (size.price + configTotals.cost + configTotals.margin)";

/** The choices a customer starts with. */
export const startOptions = (product: Pick<Product, "configuration">) =>
  product.configuration.map(({ id, ...field }) => ({
    id,
    value:
      field.default ||
      (field.type === "textarea"
        ? "…"
        : field.required
          ? (field.options[0]?.id ?? "")
          : ""),
  }));

/** One piece in one size: what it sells for and what the material costs. */
export function unitPrice(product: Product, size: number) {
  const dimensions = product.size.options[size]?.dimensions;
  if (!dimensions) return {};
  const item = {
    id: "unit",
    productId: product.id,
    size: { dimensions: [dimensions[0], dimensions[1]] as [number, number] },
    configuration: startOptions(product),
    files: {
      pieces: 1,
      items: [
        {
          id: "0",
          name: "",
          size: 1,
          s3Key: "",
          hasThumbnail: false,
          pieces: 1,
        },
      ],
    },
  };
  const quote = quoteItem(
    {
      ...product,
      status: "active",
      files: { ...product.files, min: 1, max: undefined },
    },
    item,
  );
  return {
    cents: quote.ok ? quote.cents : undefined,
    cost: estimateMaterials(product.materialRules, item, 1)?.cents,
  };
}

/** Whether every size has a price of its own. */
export const pricedBySize = ({ pricing }: Pick<ProductPayload, "pricing">) =>
  /\bsize\.price\b/.test(pricing?.formula ?? "");

/** Keeps today's price of one piece and turns the formula into a table. */
export function priceBySize(
  product: Product,
): Pick<Product, "size" | "pricing"> {
  const options = /\bconfig(Totals)?\b/.test(product.pricing.formula ?? "");
  const chosen = startOptions(product);
  const extra = options
    ? product.configuration.reduce((sum, field, i) => {
        const option =
          field.type === "radio-card" &&
          field.options.find(({ id }) => id === chosen[i].value);
        return option ? sum + option.price.cost + option.price.margin : sum;
      }, 0)
    : 0;
  return {
    size: {
      ...product.size,
      options: product.size.options.map((size, i) => {
        const { cents } = unitPrice(product, i);
        return {
          ...size,
          price: Math.max(0, Math.round((cents ?? 0) - extra * 100) / 100),
        };
      }),
    },
    pricing: { ...product.pricing, formula: options ? withOptions : perPiece },
  };
}

/** Every price up or down by a percentage. */
export function scalePrices(
  product: Product,
  percent: number,
): Pick<Product, "size" | "pricing"> {
  const factor = 1 + percent / 100;
  if (!pricedBySize(product))
    return {
      size: product.size,
      pricing: {
        ...product.pricing,
        formula: `(${product.pricing.formula}) * ${+factor.toFixed(4)}`,
      },
    };
  return {
    pricing: product.pricing,
    size: {
      ...product.size,
      options: product.size.options.map((size) => ({
        ...size,
        price:
          size.price === undefined
            ? undefined
            : Math.round(size.price * factor * 100) / 100,
      })),
    },
  };
}

export const gapKinds = ["price", "names", "text", "image", "cost"] as const;
export type Gap = (typeof gapKinds)[number];

/** What somebody still has to fill in. */
export function productGaps(product: Product): Gap[] {
  const filled = (text?: { sk: string; en: string }) =>
    !!text?.sk?.trim() && !!text.en?.trim();
  const sizes = product.size.options ?? [];
  const missing = {
    price:
      !sizes.length ||
      sizes.some((_, i) => unitPrice(product, i).cents === undefined),
    names: !filled(product.name) || !filled(product.slug),
    text: !filled(product.description),
    image: !product.image,
    cost:
      !product.materialRules?.length ||
      !!materialVariants(product, product.materialRules).missing?.length,
  };
  return gapKinds.filter((kind) => missing[kind]);
}

/** Customers cannot order without these. */
export const blocking = (gaps: Gap[]) =>
  gaps.filter((gap) => gap === "price" || gap === "names");
