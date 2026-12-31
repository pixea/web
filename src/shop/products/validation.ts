import { productSchema, type ProductPayload } from "@/db/validation";

function validNames(items: { id: string; name: { sk: string; en: string } }[]) {
  return (
    items.every(
      ({ id, name }) => id.trim() && name.sk.trim() && name.en.trim(),
    ) && new Set(items.map(({ id }) => id)).size === items.length
  );
}

export function parseProduct(
  value: string,
): { ok: true; product: ProductPayload } | { ok: false; issue: string } {
  let input: unknown;
  try {
    input = JSON.parse(value);
  } catch {
    return { ok: false, issue: "invalid" };
  }
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return {
      ok: false,
      issue:
        field === "size"
          ? "invalidSize"
          : field === "configuration"
            ? "invalidChoice"
            : "invalid",
    };
  }
  const product = parsed.data;
  const sizes = product.size.options;
  if (
    sizes.some(({ dimensions }) => dimensions.some((n) => n <= 0)) ||
    new Set(sizes.map(({ dimensions }) => dimensions.join("x"))).size !==
      sizes.length ||
    sizes.filter((size) => size.common).length > 1
  ) {
    return { ok: false, issue: "invalidSize" };
  }
  if (!validNames(product.configuration))
    return { ok: false, issue: "invalidChoice" };
  for (const field of product.configuration) {
    if (field.type !== "radio-card") continue;
    if (!validNames(field.options))
      return { ok: false, issue: "invalidChoice" };
    if (
      field.default !== undefined &&
      !field.options.some(({ id }) => field.default === id)
    ) {
      return { ok: false, issue: "invalidDefault" };
    }
  }
  return { ok: true, product };
}
