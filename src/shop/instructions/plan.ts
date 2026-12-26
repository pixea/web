import { z } from "zod";
import type { Product } from "@/db/schema";
import type { ShoppingCartItem } from "@/db/validation";
import { quoteItem } from "../../utils/pricing.ts";
import { photoFit } from "../../utils/photo-fit.ts";

export const plan = z.strictObject({
  product: z.string().min(1).max(128),
  size: z.array(z.number().positive()).length(2),
  options: z
    .array(z.strictObject({ id: z.string(), value: z.string() }))
    .max(25),
  each: z.int().min(1).max(999),
  landscape: z.int().min(1).max(999).nullable(),
  portrait: z.int().min(1).max(999).nullable(),
  budget: z.int().nonnegative().nullable(),
});
export type Plan = z.infer<typeof plan>;
export const interpretation = z.strictObject({
  kind: z.enum(["direct", "idea", "quantity", "clarify", "unavailable"]),
  choices: z.array(plan).max(3),
});
export type Interpretation = z.infer<typeof interpretation>;

export function orientation(metadata?: Record<string, unknown>) {
  const { width, height } = metadata ?? {};
  return typeof width !== "number" ||
    typeof height !== "number" ||
    !(width > 0 && height > 0)
    ? "unknown"
    : width > height
      ? "landscape"
      : width < height
        ? "portrait"
        : "square";
}

export function selection(item: ShoppingCartItem) {
  return (
    item.uploadOrder ??
    [...(item.files?.items ?? []), ...(item.pendingUploads ?? [])].map(
      (f) => f.id,
    )
  );
}

export function prepare(
  product: Product,
  item: ShoppingCartItem,
  choice: Plan,
) {
  if (
    product.id !== choice.product ||
    !item.files?.items.length ||
    item.pendingUploads?.length
  )
    return;
  const ids = new Set(choice.options.map((v) => v.id));
  if (
    ids.size !== choice.options.length ||
    choice.options.some(({ id, value }) => {
      const option = product.configuration.find((o) => o.id === id);
      return (
        option?.type !== "radio-card" ||
        !option.options.some((o) => o.id === value)
      );
    })
  )
    return;
  const perPhoto = product.files.piecePerFile !== false;
  const variable = choice.landscape !== null || choice.portrait !== null;
  if (
    variable &&
    (!perPhoto ||
      item.files.items.some((f) => orientation(f.metadata) === "unknown"))
  )
    return;
  const dimensions: [number, number] = [choice.size[0], choice.size[1]];
  const existing = (item.configuration ?? []).filter(
    (o) => o.value && !ids.has(o.id),
  );
  if (product.id !== item.productId && existing.some((o) => o.value)) return;
  const proposed: ShoppingCartItem = {
    ...item,
    productId: product.id,
    size: { dimensions },
    configuration: [...choice.options, ...existing],
    files: {
      pieces: choice.each,
      items: item.files.items.map((file) => {
        const shape = orientation(file.metadata);
        const pieces =
          shape === "landscape"
            ? choice.landscape
            : shape === "portrait"
              ? choice.portrait
              : null;
        return { ...file, pieces: pieces ?? choice.each };
      }),
    },
  };
  const quote = quoteItem(product, proposed);
  if (!quote.ok || (choice.budget !== null && quote.cents > choice.budget))
    return;
  return {
    quote,
    soft: quote.item.files.items.filter(
      (f) => photoFit(f.metadata, dimensions)?.soft,
    ).length,
  };
}
