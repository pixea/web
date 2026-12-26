import { Button, Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import Image from "next/image";
import { notFound } from "next/navigation";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/routing";
import { getProduct, productImage } from "@/lib/catalog";
import { startingPrice } from "@/utils/pricing";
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
  const number = new Intl.NumberFormat(locale);
  const priced = !!product.pricing.formula?.trim();
  const price = startingPrice(product);
  const description = product.description[locale]?.trim();
  const dimensions = product.size.options.map(
    ({ dimensions }) =>
      dimensions.map((mm) => number.format(mm / 10)).join(" × ") + " cm",
  );
  return (
    <Container className="w-full">
      <article className="my-5 grid items-center gap-7 sm:my-12 sm:grid-cols-2 md:gap-16">
        <div className="min-w-0 break-words">
          <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">
            {product.name[locale]}
          </h1>
          {price !== null && (
            <p className="mt-2 text-xl font-semibold text-blue-11">
              {t("from", {
                price: new Intl.NumberFormat(locale, {
                  style: "currency",
                  currency: "EUR",
                  minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
                }).format(price),
              })}
            </p>
          )}
          {description && (
            <p className="mt-4 whitespace-pre-line text-lg text-gray-11">
              {description}
            </p>
          )}
          <dl className="mt-6 grid gap-4 border-y border-gray-6 py-4">
            <div>
              <dt className="font-semibold">{t("sizes")}</dt>
              <dd>{dimensions.join(", ")}</dd>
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
          <p className="mt-6 text-pretty text-gray-11">
            {priced ? t("quote") : t("notForSale")}
          </p>
          <Button size="4" mt="4" asChild>
            {priced ? (
              <Link
                prefetch={false}
                href={{
                  pathname: "/order/item/[id]",
                  params: { id: crypto.randomUUID() },
                  query: { productId: product.id },
                }}
              >
                {t("start")}
              </Link>
            ) : (
              <Link href="/contact">{t("contact")}</Link>
            )}
          </Button>
        </div>
        {src && (
          <Image
            src={src}
            alt=""
            width={900}
            height={600}
            loading="eager"
            sizes="(min-width: 1168px) 536px, (min-width:768px) 45vw, 100vw"
            className="w-full aspect-[3/2] order-first object-cover rounded-3"
          />
        )}
      </article>
      <MoreProducts except={product.id} />
    </Container>
  );
}
