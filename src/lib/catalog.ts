import { eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { cache } from "react";
import getDb from "@/db";
import { products } from "@/db/schema";
import { shopOrder } from "@/shop/products/order";
import type { Locales } from "@/i18n/locales";
import {
  storefrontName,
  hasListing,
  hasPrintSizes,
  hasPrintPrice,
} from "@/shop/print-products";

export { hasListing };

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
      files: products.files,
      pricing: products.pricing,
    })
    .from(products)
    .where(eq(products.status, "active"))
    .orderBy(...shopOrder);

  return rows
    .map((row) => ({ ...row, name: storefrontName(row.name) }))
    .filter((product) => hasListing(product, locale) && hasPrintSizes(product));
});

export const getCatalog = cache(async () =>
  (await activeProducts()).filter(hasPrintPrice),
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
