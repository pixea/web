import { z } from "zod";
import type { OrderItemPayload, ProductPayload } from "@/db/validation";

const decimal = z.number().min(0).max(10_000_000).multipleOf(0.0001);
const materialSchema = z.object({
  name: z.string().trim().min(1).max(100),
  unit: z.string().trim().min(1).max(24),
  quantity: decimal,
  unitCost: decimal,
});
export const entriesSchema = z.array(materialSchema).min(1).max(100);
export const rulesSchema = z
  .array(
    materialSchema.extend({
      dimensions: z.tuple([z.number(), z.number()]).optional(),
      choices: z.array(z.object({ id: z.string(), value: z.string() })),
    }),
  )
  .max(100);

export type Material = z.infer<typeof materialSchema>;
export type MaterialRule = z.infer<typeof rulesSchema>[number];
export type MaterialRecord = {
  itemId: string;
  entries: Material[];
  cents: number;
};

type Options = Pick<OrderItemPayload, "size" | "configuration">;

export function validRules(product: ProductPayload, rules: MaterialRule[]) {
  return rules.every(({ dimensions, choices }) => {
    if (
      dimensions &&
      !product.size.options.some((s) =>
        s.dimensions.every((n, i) => n === dimensions[i]),
      )
    )
      return false;
    return (
      new Set(choices.map((c) => c.id)).size === choices.length &&
      choices.every(({ id, value }) =>
        product.configuration.some(
          (field) =>
            field.id === id &&
            field.type === "radio-card" &&
            (field.options.some((o) => o.id === value) ||
              (!field.required && !value)),
        ),
      )
    );
  });
}

export function materialRecord(
  itemId: string,
  entries: Material[],
): MaterialRecord | null {
  const values = entriesSchema.safeParse(entries);
  if (!values.success) return null;
  let cents = 0;
  for (const { quantity, unitCost } of values.data) {
    const scaled = Math.round(quantity * 10000) * Math.round(unitCost * 10000);
    if (!Number.isSafeInteger(scaled)) return null;
    cents += Math.round(scaled / 1_000_000);
  }
  return { itemId, entries: values.data, cents };
}

function matches(rule: MaterialRule, item: Options) {
  return (
    !rule.dimensions?.some((n, i) => n !== item.size.dimensions[i]) &&
    rule.choices.every((choice) =>
      item.configuration.some(
        (c) => c.id === choice.id && c.value === choice.value,
      ),
    )
  );
}

export function materialVariants(
  product: Pick<ProductPayload, "size" | "configuration">,
  rules: MaterialRule[],
) {
  const options = product.configuration.map((field) =>
    field.type === "textarea"
      ? [field.default || "…"]
      : [...field.options.map((o) => o.id), ...(!field.required ? [""] : [])],
  );
  const perSize = options.reduce((total, list) => total * list.length, 1);
  const total = product.size.options.length * perSize;
  function variant(index: number) {
    const dimensions = product.size.options[Math.floor(index / perSize)]
      .dimensions as [number, number];
    const configuration = product.configuration.map(({ id }, j) => {
      const value = options[j][index % options[j].length];
      index = Math.floor(index / options[j].length);
      return { id, value };
    });
    return { size: { dimensions }, configuration };
  }

  // Keep the editor responsive for large Cartesian products. Every page
  // can still be checked individually when a full scan would be expensive.
  const covered = (item: Options) => rules.some((rule) => matches(rule, item));
  const missing: number[] | undefined = total <= 4096 ? [] : undefined;
  if (missing) {
    for (let i = 0; i < total; i++) {
      if (!covered(variant(i))) missing.push(i);
    }
  }
  return { total, variant, missing, covered };
}

export function estimateMaterials(
  rules: MaterialRule[] | null | undefined,
  item: Options & { id: string },
  quantity: number,
) {
  if (!rules?.length) return null;
  const parsed = rulesSchema.safeParse(rules);
  if (!parsed.success) return null;
  const entries = parsed.data.flatMap((rule) => {
    if (!matches(rule, item)) return [];
    return [
      {
        name: rule.name,
        unit: rule.unit,
        quantity: (Math.round(rule.quantity * 10000) * quantity) / 10000,
        unitCost: rule.unitCost,
      },
    ];
  });
  return materialRecord(item.id, entries);
}
