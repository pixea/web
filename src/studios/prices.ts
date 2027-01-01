import type { Locales } from "@/i18n/locales";
import { productImage } from "@/lib/catalog";
import { activeProducts } from "@/shop/cart/editor";
import { customerPrices } from "@/shop/customer-prices";
import { unitPrice } from "@/shop/products/prices";

/** One piece in every size: the usual price and what this photographer pays. */
export async function studioPrices(
  db: D1Database,
  owner: string,
  locale: Locales,
) {
  const products = await activeProducts(locale);
  const rates = await customerPrices(
    db,
    owner,
    products.map(({ id }) => ({ productId: id })),
  );
  return products.map((product) => {
    const percent =
      rates.find(({ productId }) => productId === product.id)?.percent ?? 0;
    return {
      id: product.id,
      name: product.name[locale],
      image: productImage(product.image),
      updated: product.updated,
      min: product.files.min ?? 1,
      max: product.files.max,
      percent,
      sizes: product.size.options.flatMap(({ dimensions }, i) => {
        const { cents } = unitPrice(product, i);
        if (cents === undefined) return [];
        return [
          {
            label: dimensions.map((mm) => mm / 10).join(" × ") + " cm",
            usual: cents,
            own: cents - Math.round((cents * percent) / 100),
          },
        ];
      }),
    };
  });
}
