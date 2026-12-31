import { z } from "zod";
import type { Product } from "@/db/schema";
import type { OrderItemFilePayload, ShoppingCartItem } from "@/db/validation";
import { quoteItem } from "../../utils/pricing.ts";
import { photoFit } from "../../utils/photo-fit.ts";
import type { NumberedFile, Scope } from "../request.ts";

const count = z.int().min(1).max(999);
const number = z.int().min(1).max(100000);
export const plan = z.strictObject({
  product: z.string().min(1).max(128),
  size: z.array(z.number().positive()).length(2),
  options: z
    .array(z.strictObject({ id: z.string(), value: z.string() }))
    .max(25),
  files: z
    .array(
      z.strictObject({
        from: number,
        to: number,
        each: count,
        landscape: count.nullable(),
        portrait: count.nullable(),
      }),
    )
    .min(1)
    .max(200),
});
export type Plan = z.infer<typeof plan>;
export const orderPlan = z.strictObject({
  items: z.array(plan).min(1).max(20),
  budget: z.int().nonnegative().nullable(),
});
export type OrderPlan = z.infer<typeof orderPlan>;
export const interpretation = z.strictObject({
  kind: z.enum(["direct", "idea", "quantity", "clarify", "unavailable"]),
  choices: z.array(orderPlan).max(3),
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

/** The files a plan names, each once. Nothing is guessed: an unknown number
 *  or the same file twice in one item makes the plan unusable. */
function pick(perPhoto: boolean, files: Map<number, NumberedFile>, plan: Plan) {
  const picked = new Map<number, OrderItemFilePayload>();
  const first = plan.files[0];
  for (const { from, to, each, landscape, portrait } of plan.files) {
    if (to < from || to - from >= files.size) return;
    const variable = landscape !== null || portrait !== null;
    // One calendar or book has one number of copies, whatever is in it.
    if (!perPhoto && (variable || each !== first.each)) return;
    for (let n = from; n <= to; n++) {
      const entry = files.get(n);
      if (!entry || picked.has(n)) return;
      const { number, ...file } = entry;
      const shape = orientation(file.metadata);
      if (variable && shape === "unknown") return;
      const pieces =
        shape === "landscape"
          ? landscape
          : shape === "portrait"
            ? portrait
            : null;
      picked.set(number, { ...file, pieces: pieces ?? each });
    }
  }
  return [...picked].sort(([a], [b]) => a - b).map(([, file]) => file);
}

function prepareItem(
  product: Product,
  files: Map<number, NumberedFile>,
  choice: Plan,
  bases: ShoppingCartItem[],
  draft: boolean,
) {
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
  const picked = pick(product.files.piecePerFile !== false, files, choice);
  if (!picked) return;
  const dimensions: [number, number] = [choice.size[0], choice.size[1]];
  // An item the customer keeps stays itself, with its note and its crops.
  const chosen = new Set(picked.map((file) => file.id));
  const shared = (line: ShoppingCartItem) =>
    line.files?.items.filter((file) => chosen.has(file.id)).length ?? 0;
  const base = draft
    ? bases[0]
    : bases
        .filter((line) => line.productId === product.id && shared(line))
        .sort((a, b) => shared(b) - shared(a))[0];
  const same = base?.productId === product.id;
  const existing = same
    ? (base.configuration ?? []).filter((o) => o.value && !ids.has(o.id))
    : [];
  const crops = new Map(
    base?.size?.dimensions.join() === dimensions.join()
      ? base.files?.items.map((file) => [file.id, file.crop])
      : [],
  );
  const proposed: ShoppingCartItem = {
    ...(base?.comment && { comment: base.comment }),
    id: base?.id ?? crypto.randomUUID(),
    productId: product.id,
    size: { dimensions },
    configuration: [...choice.options, ...existing],
    files: {
      pieces: choice.files[0].each,
      items: picked.map((file) => {
        const crop = crops.get(file.id);
        return crop ? { ...file, crop } : file;
      }),
    },
  };
  const quote = quoteItem(product, proposed);
  if (!quote.ok) return;
  return {
    product,
    base,
    quote,
    soft: quote.item.files.items.filter(
      (f) => photoFit(f.metadata, dimensions)?.soft,
    ).length,
  };
}

/** Turns an interpreted request into bag items, or into nothing at all when
 *  any part of it can't be made exactly as asked. */
export function prepareOrder(
  products: Product[],
  source: Scope,
  order: OrderPlan,
) {
  if (!source.files.length || source.files.length !== source.numbers.length)
    return;
  const files = new Map(
    source.files.map(({ crop, pieces, ...file }) => {
      void crop;
      void pieces;
      return [file.number, file as NumberedFile] as const;
    }),
  );
  let bases = source.lines;
  const lines = [];
  for (const choice of order.items) {
    const product = products.find((p) => p.id === choice.product);
    const line =
      product && prepareItem(product, files, choice, bases, source.draft);
    if (!line) return;
    if (source.draft) {
      // Every part of a split draft carries its note. Only one keeps its id.
      if (lines.length) line.quote.item.id = crypto.randomUUID();
    } else bases = bases.filter((entry) => entry !== line.base);
    lines.push(line);
  }
  const cents = lines.reduce((sum, { quote }) => sum + quote.cents, 0);
  if (order.budget !== null && cents > order.budget) return;
  // Notes typed for one product must not disappear with it.
  if (
    source.draft &&
    source.lines[0].configuration?.some((o) => o.value) &&
    !lines.some(({ product }) => product.id === source.lines[0].productId)
  )
    return;
  return { lines, cents };
}
