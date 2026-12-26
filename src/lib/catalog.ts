import { desc, eq, sql } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { cache } from "react";
import getDb from "@/db";
import { products, type Product } from "@/db/schema";
import type { Locales } from "@/i18n/locales";

export function hasListing(
  product: Pick<Product, "name" | "slug">,
  locale: Locales,
) {
  return (
    !!product.name[locale]?.trim() &&
    /^[a-z0-9][a-z0-9_-]*$/i.test(product.slug[locale] ?? "")
  );
}

const activeProducts = cache(async () => {
  const locale = (await getLocale()) as Locales;
  const rows = await getDb()
    .select({
      id: products.id,
      name: products.name,
      slug: products.slug,
      image: products.image,
      description: products.description,
      configuration: products.configuration,
      size: products.size,
      priced: sql<number>`length(trim(json_extract(${products.pricing}, '$.formula'))) > 0`,
    })
    .from(products)
    .where(eq(products.status, "active"))
    .orderBy(desc(products.created), products.id);

  return rows.filter(
    (product) =>
      hasListing(product, locale) &&
      product.size.options?.length &&
      product.size.options.every(
        ({ dimensions }) =>
          dimensions?.length === 2 &&
          dimensions.every((n) => Number.isFinite(n) && n > 0),
      ),
  );
});

export const getCatalog = cache(async () =>
  (await activeProducts()).filter((product) => product.priced),
);

export async function getProduct(slug: string, locale: Locales) {
  return (await activeProducts()).find(
    (product) => product.slug[locale] === slug,
  );
}

export function productLink(slug: string) {
  return { pathname: "/product/[slug]" as const, params: { slug } };
}

export function productImage(image: string | null) {
  return image &&
    ["canvas.jpg", "custom.jpg", "panel.jpg", "photo.jpg"].includes(image)
    ? "/products/" + image
    : null;
}
