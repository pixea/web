import { asc, eq } from "drizzle-orm";
import type getDb from "@/db";
import { products, type Product } from "../db/schema.ts";
import type { Locales } from "@/i18n/locales";

/** Keep the storefront consistent while old catalogues still use the former name. */
export function storefrontName(name: Product["name"]) {
  return name.sk === "Fotografia na doske"
    ? { ...name, sk: "Fotopanel" }
    : name;
}

export function hasListing(
  product: Pick<Product, "name" | "slug">,
  locale: Locales,
) {
  return (
    !!product.name[locale]?.trim() &&
    /^[a-z0-9][a-z0-9_-]*$/i.test(product.slug[locale] ?? "")
  );
}

export function hasPrintSizes(product: Pick<Product, "size">) {
  const options = product.size.options;
  return (
    !!options?.length &&
    options.every(
      ({ dimensions }) =>
        dimensions?.length === 2 &&
        dimensions.every((n) => Number.isFinite(n) && n > 0),
    )
  );
}

export function hasPrintPrice(product: Pick<Product, "pricing">) {
  return !!product.pricing.formula?.trim();
}

export async function listPrintProducts(
  db: ReturnType<typeof getDb>,
  locale: Locales,
) {
  const rows = await db
    .select()
    .from(products)
    .where(eq(products.status, "active"))
    .orderBy(asc(products.created), asc(products.id));
  return rows
    .map((row) => ({ ...row, name: storefrontName(row.name) }))
    .filter(
      (product) =>
        hasListing(product, locale) &&
        hasPrintPrice(product) &&
        hasPrintSizes(product),
    );
}
