import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Photo } from "@/components/shop/photo";
import { sizeLabel, toSize } from "@/components/shop/print";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getProduct, productImage } from "@/lib/catalog";
import { getStartingPrice } from "@/lib/tiles";
import MoreProducts from "./more-products";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const locale = (await getLocale()) as Locales;
  const product = await getProduct(slug, locale);
  if (!product) notFound();

  const t = await getTranslations("Shop");
  const src = productImage(product.image);
  const priced = !!product.pricing.formula?.trim();
  const price = await getStartingPrice(product);
  const description = product.description[locale]?.trim();
  const sizes = product.size.options.map(
    ({ dimensions }) => sizeLabel(toSize(dimensions), locale) + " cm",
  );
  return (
    <Container className="w-full">
      <article className="my-5 grid items-center gap-7 sm:my-12 sm:grid-cols-2 md:gap-16">
        <div className="min-w-0 break-words">
          <h1>{product.name[locale]}</h1>
          {price && (
            <p className="mt-2 text-lg font-semibold tabular-nums">{price}</p>
          )}
          {description && (
            <p className="mt-4 whitespace-pre-line text-lg">
              {description}
            </p>
          )}
          <dl className="mt-6 grid gap-4 border-y border-[var(--line)] py-4">
            <div>
              <dt className="font-semibold">{t("sizes")}</dt>
              <dd>{sizes.join(", ")}</dd>
            </div>
            {product.configuration.map((field) => {
              if (field.type !== "radio-card" || !field.name[locale]?.trim())
                return null;
              const options = field.options
                .map((option) => option.name[locale]?.trim())
                .filter(Boolean);
              return (
                options.length > 0 && (
                  <div key={field.id}>
                    <dt className="font-semibold">{field.name[locale]}</dt>
                    <dd>{options.join(", ")}</dd>
                  </div>
                )
              );
            })}
          </dl>
          <p className="mt-6 text-pretty text-[var(--muted)]">
            {priced ? t("quote") : t("notForSale")}
          </p>
          {priced ? (
            <Link
              prefetch={false}
              href={{
                pathname: "/order/item/[id]",
                params: { id: crypto.randomUUID() },
                query: { productId: product.id },
              }}
              className="btn btn-main mt-4"
            >
              {t("start")}
            </Link>
          ) : (
            <Link href="/contact" className="btn btn-main mt-4">
              {t("contact")}
            </Link>
          )}
        </div>
        {src && (
          <Photo
            src={src}
            alt=""
            loading="eager"
            sizes="(min-width: 1168px) 536px, (min-width:768px) 45vw, 100vw"
            className="order-first aspect-[3/2] w-full rounded-[1.25rem]"
          />
        )}
      </article>
      <MoreProducts except={product.id} />
    </Container>
  );
}
