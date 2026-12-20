import { productImage } from "@/shop/bag";
import { getLocale } from "next-intl/server";
import Image from "next/image";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/routing";
import { catalog } from "@/shop/bag";

export default async function MoreProducts({ exclude }: { exclude?: string }) {
  const locale = (await getLocale()) as Locales;
  const products = (await catalog()).filter((p) => p.id !== exclude);
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 w-full max-w-6xl mx-auto">
      {products.map((p) => (
        <Link
          className="group space-y-3"
          key={p.id}
          href={{
            pathname: "/product/[slug]",
            params: { slug: p.slug[locale] },
          }}
        >
          <div className="overflow-hidden rounded-2xl">
            <Image
              unoptimized
              width={640}
              height={480}
              src={productImage(p.image)}
              alt=""
              className="object-cover aspect-[4/3] w-full transition-transform group-hover:scale-105"
            />
          </div>
          <h2 className="text-xl font-semibold">{p.name[locale]} ↗</h2>
        </Link>
      ))}
    </div>
  );
}
