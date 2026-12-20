import { productImage } from "@/shop/bag";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import Image from "next/image";
import Markdown from "react-markdown";
import { Button } from "@radix-ui/themes";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/routing";
import { labels, printDimensions } from "@/shop/labels";
import { catalog } from "@/shop/bag";
import MoreProducts from "./more-products";

export default async function Product({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const locale = (await getLocale()) as Locales,
    t = labels[locale];
  const { slug } = await params;
  const product = (await catalog()).find((p) => p.slug[locale] === slug);
  if (!product) notFound();
  return (
    <div className="shop max-w-6xl">
      <section className="grid md:grid-cols-2 gap-10 items-center mb-12">
        <Image
          unoptimized
          src={productImage(product.image)}
          alt={product.name[locale]}
          width={740}
          height={570}
          className="rounded-2xl"
        />
        <div className="space-y-6">
          <h1>{product.name[locale]}</h1>
          <Markdown skipHtml>{product.description[locale]}</Markdown>
          <p>
            {t.size} ·{" "}
            {product.size.options
              .map((o) => printDimensions(o.dimensions, locale))
              .join(", ")}
          </p>
          <Button size="4" asChild>
            <Link
              href={{ pathname: "/order", query: { productId: product.id } }}
            >
              {t.start}
            </Link>
          </Button>
        </div>
      </section>
      <MoreProducts exclude={product.id} />
    </div>
  );
}
