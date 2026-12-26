import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { getLocale } from "next-intl/server";
import Image from "next/image";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getCatalog, productImage, productLink } from "@/lib/catalog";

type Products = Awaited<ReturnType<typeof getCatalog>>;

export default async function ProductList({
  products,
  select = false,
}: {
  products: Products;
  select?: boolean;
}) {
  const locale = (await getLocale()) as Locales;
  const single = products.length === 1;
  return (
    <ul
      className={
        single ? "" : "grid gap-x-6 gap-y-8 xs:grid-cols-2 sm:grid-cols-3"
      }
    >
      {products.map(({ id, slug, name, image, description }) => {
        const src = productImage(image);
        const href = select
          ? {
              pathname: "/order/item/[id]" as const,
              params: { id: crypto.randomUUID() },
              query: { productId: id },
            }
          : productLink(slug[locale]);
        return (
          <li key={id} className="min-w-0">
            <Link
              prefetch={false}
              href={href}
              className={
                single && src
                  ? "group grid items-center gap-3 sm:grid-cols-2 sm:gap-10"
                  : "group grid gap-3"
              }
            >
              {src && (
                <span className="overflow-hidden rounded-3 bg-gray-3">
                  <Image
                    src={src}
                    alt=""
                    width={600}
                    height={400}
                    sizes={
                      single
                        ? "(min-width: 1168px) 548px, (min-width:768px) 46vw, 100vw"
                        : "(min-width: 1168px) 363px, (min-width:768px) 31vw, (min-width:520px) 47vw, 100vw"
                    }
                    className="aspect-[3/2] w-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.035]"
                  />
                </span>
              )}
              <span className="min-w-0">
                <span className="flex items-center justify-between gap-3 text-xl font-semibold tracking-tight">
                  <span className="min-w-0 break-words underline-offset-4 group-hover:underline">
                    {name[locale]}
                  </span>
                  <ArrowRightIcon
                    aria-hidden
                    className="size-5 shrink-0 text-blue-11 motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
                  />
                </span>
                {select && description[locale]?.trim() && (
                  <span className="mt-1 block break-words text-gray-11">
                    {description[locale]}
                  </span>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
