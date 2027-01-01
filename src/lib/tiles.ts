import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { toSize } from "@/components/shop/print";
import type { Tile } from "@/components/shop/product-tiles";
import type { Locales } from "@/i18n/locales";
import { getCatalog, productImage, productLink } from "@/lib/catalog";
import { startingPrice } from "@/utils/pricing";

export async function getStartingPrice(
  product: Parameters<typeof startingPrice>[0],
) {
  const price = startingPrice(product);
  if (price === null) return;
  const [t, format] = await Promise.all([
    getTranslations("Shop"),
    getFormatter(),
  ]);
  return t("from", {
    price: format.number(price, {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
    }),
  });
}

/** The catalogue in the shape the shared product tiles expect. */
export async function getTiles(): Promise<Tile[]> {
  const locale = (await getLocale()) as Locales;
  return Promise.all(
    (await getCatalog()).map(async (product) => ({
      id: product.id,
      sizes: product.size.options.map(({ dimensions }) => toSize(dimensions)),
      name: product.name[locale],
      description: product.description[locale]?.trim() || undefined,
      image: productImage(product.image),
      price: await getStartingPrice(product),
      href: productLink(product.slug[locale]),
    })),
  );
}
