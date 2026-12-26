import { Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { toSize } from "@/components/shop/print";
import { ProductView } from "@/components/shop/product-view";
import type { Locales } from "@/i18n/locales";
import { getProduct, productImage } from "@/lib/catalog";
import { getStartingPrice, getTiles } from "@/lib/tiles";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const locale = (await getLocale()) as Locales;
  const product = await getProduct(slug, locale);
  if (!product) notFound();

  const [price, tiles] = await Promise.all([
    getStartingPrice(product),
    getTiles(),
  ]);
  return (
    <Container className="w-full">
      <ProductView
        name={product.name[locale]}
        description={product.description[locale]?.trim() || undefined}
        image={productImage(product.image)}
        price={price}
        sizes={product.size.options.map(({ dimensions }) => toSize(dimensions))}
        options={product.configuration.flatMap((field) => {
          if (field.type !== "radio-card" || !field.name[locale]?.trim())
            return [];
          const choices = field.options
            .filter((option) => option.name[locale]?.trim())
            .map((option) => ({
              id: option.id,
              name: option.name[locale],
              description: option.description?.[locale]?.trim() || undefined,
            }));
          return choices.length
            ? [{ id: field.id, name: field.name[locale], choices }]
            : [];
        })}
        order={
          product.pricing.formula?.trim()
            ? {
                pathname: "/order/item/[id]",
                params: { id: crypto.randomUUID() },
                query: { productId: product.id },
              }
            : undefined
        }
        more={tiles
          .filter(({ id }) => id !== product.id)
          .map((tile) => ({ ...tile, description: undefined }))}
      />
    </Container>
  );
}
