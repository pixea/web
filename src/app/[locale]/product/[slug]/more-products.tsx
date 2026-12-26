import { getLocale, getTranslations } from "next-intl/server";
import Image from "next/image";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/routing";
import { getCatalog, productImage, productLink } from "@/lib/catalog";

export default async function MoreProducts({ except }: { except?: string }) {
  const locale = (await getLocale()) as Locales;
  const list = (await getCatalog()).filter(({ id }) => id !== except);
  if (!list.length) return null;
  const t = await getTranslations("Shop");
  return (
    <section className="border-t border-gray-6 py-8">
      <h2 className="mb-6 text-2xl font-semibold tracking-tight">
        {except ? t("related") : t("products")}
      </h2>
      <ul
        className={
          list.length === 1 ? "" : "grid gap-6 xs:grid-cols-2 sm:grid-cols-3"
        }
      >
        {list.map(({ id, slug, name, image }) => {
          const src = productImage(image);
          return (
            <li key={id}>
              <Link
                prefetch={false}
                href={productLink(slug[locale])}
                className={
                  list.length === 1 && src
                    ? "group grid items-center sm:grid-cols-2 sm:gap-10"
                    : "group block"
                }
              >
                {src && (
                  <Image
                    src={src}
                    alt=""
                    width={480}
                    height={320}
                    sizes="(min-width: 768px) 372px, 100vw"
                    className="mb-3 aspect-[3/2] w-full object-cover"
                  />
                )}
                <span className="flex items-center justify-between gap-3 text-xl font-medium">
                  <span className="min-w-0 break-words underline-offset-4 group-hover:underline">
                    {name[locale]}
                  </span>
                  <span aria-hidden>→</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
