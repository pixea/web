import type { Product } from "@/db/schema";
import type { Material, Choices } from "@/db/validation";
import { buildPriceContext, evaluatePriceFormula } from "@/utils/pricing";

export const cents = (euros: number) =>
  Math.round((euros + Number.EPSILON) * 100);
export { money } from "./money";
export const materialCost = (materials: Material[]) =>
  materials.reduce((sum, m) => sum + cents(m.quantity * m.unitCost), 0);

export function configure(product: Product, item: Choices): Choices {
  const size =
    product.size.options.find((o) => o.common) ?? product.size.options[0];
  const saved = item.productId === product.id;
  return {
    productId: product.id,
    files: item.files,
    size:
      saved && item.size
        ? item.size
        : { dimensions: size.dimensions as [number, number] },
    configuration: product.configuration.map((c) => ({
      id: c.id,
      value:
        (saved
          ? item.configuration.find((s) => s.id === c.id)?.value
          : undefined) ??
        c.default ??
        "",
    })),
  };
}

export function estimate(product: Product, item: Choices) {
  const context = buildPriceContext(product, item);
  const { width, height } = context.size;
  const { totalPieces, count } = context.files;
  const multiplier = {
    piece: totalPieces,
    file: count,
    item: 1,
    m2: (width * height * totalPieces) / 1e6,
  };
  const materials = product.materials
    .filter(
      (m) =>
        (!m.size || m.size === [width, height].join("x")) &&
        (!m.option ||
          item.configuration.some((c) => m.option === c.id + "=" + c.value)),
    )
    .map(({ name, unit, quantity, basis, unitCost }) => ({
      name,
      unit,
      quantity: quantity * multiplier[basis],
      unitCost,
    }));
  const estimated = materials.length ? materialCost(materials) : null;
  return { context, materials, estimated };
}

export function reducedPrice(
  standard: number,
  base: number | null,
  reduction: number,
) {
  return (
    standard -
    (base === null
      ? 0
      : Math.round((Math.max(0, standard - base) * reduction) / 100))
  );
}

export function gallerySavings(price: number, percent: number) {
  if (
    !Number.isInteger(percent) ||
    percent < 1 ||
    percent > 90 ||
    !Number.isSafeInteger(price) ||
    price <= 1
  )
    return null;
  const saved = Math.min(price - 1, Math.round((price * percent) / 100));
  return saved > 0 ? { percent, saved } : null;
}

export function quote(
  product: Product,
  input: Choices,
  reduction = 0,
  galleryPercent = 0,
) {
  const item = configure(product, input);
  const { context, materials, estimated } = estimate(product, item);
  const { count, totalPieces } = context.files;
  const dimensions = item.size!.dimensions;
  const valid =
    count >= (product.files.min ?? 1) &&
    count <= (product.files.max ?? 500) &&
    product.size.options.some(
      (s) => s.dimensions.join() === dimensions.join(),
    ) &&
    product.configuration.every((c, i) => {
      const value = item.configuration[i].value;
      if (!value.trim()) return !c.required;
      return c.type === "textarea" || c.options.some((o) => o.id === value);
    });
  const { formula, baseCostFormula, marginFormula } = product.pricing;
  let base = estimated;
  let standard = 0;
  try {
    const variables = { ...context, materialCost: (estimated ?? 0) / 100 };
    if (baseCostFormula)
      base = cents(evaluatePriceFormula(baseCostFormula, variables));
    if (marginFormula && base !== null) {
      standard =
        base +
        cents(
          evaluatePriceFormula(marginFormula, {
            ...variables,
            baseCost: base / 100,
          }),
        );
    } else if (formula && !marginFormula)
      standard = cents(evaluatePriceFormula(formula, variables));
  } catch {
    standard = 0;
  }
  const price = reducedPrice(standard, base, reduction);
  const priced =
    Number.isSafeInteger(price) &&
    price > 0 &&
    price < 100000000 &&
    (base === null || (Number.isSafeInteger(base) && base >= 0));
  const galleryOffer = priced ? gallerySavings(price, galleryPercent) : null;
  return {
    item,
    materials,
    estimated,
    base,
    standard,
    galleryOffer,
    price: priced ? price - (galleryOffer?.saved ?? 0) : 0,
    totalPieces,
    ready: valid && priced,
    composite: !product.files.piecePerFile,
    name: product.name,
    options: product.configuration.map((c, i) => {
      const value = item.configuration[i].value;
      return {
        name: c.name,
        value:
          c.type === "radio-card"
            ? (c.options.find((o) => o.id === value)?.name ?? {
                en: "",
                sk: "",
              })
            : { en: value, sk: value },
      };
    }),
  };
}
export type Quote = ReturnType<typeof quote>;
export function publicQuote({
  galleryOffer,
  item,
  price,
  totalPieces,
  ready,
  composite,
  name,
  options,
}: Quote) {
  return {
    galleryOffer,
    item,
    price,
    totalPieces,
    ready,
    composite,
    name,
    options,
  };
}
export type PublicQuote = ReturnType<typeof publicQuote>;

export function margin(lines: { revenue: number; cost: number | null }[]) {
  const revenue = lines.reduce((sum, l) => sum + l.revenue, 0);
  const cost = lines.some((l) => l.cost === null)
    ? null
    : lines.reduce((sum, l) => sum + l.cost!, 0);
  const amount = cost === null ? null : revenue - cost;
  return {
    revenue,
    cost,
    amount,
    percent: amount !== null && revenue > 0 ? (amount * 100) / revenue : null,
  };
}
