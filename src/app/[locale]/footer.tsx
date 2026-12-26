import Image from "next/image";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { GuaranteeNotice } from "@/components/shop/guarantee";
import { ThemeSwitch } from "@/components/theme-switch";
import { Link } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { getCatalog, productLink } from "@/lib/catalog";
import { PolicyLinks, readPage, SupportLinks } from "@/components/shop-info";

export default async function Footer() {
  const [locale, t, header, products, about] = await Promise.all([
    getLocale() as Promise<Locales>,
    getTranslations("Shop"),
    getTranslations("Header"),
    getCatalog(),
    readPage("about"),
  ]);
  return (
    <footer className="mt-10 border-t border-gray-6 bg-gray-2 px-4 pb-5 pt-9 text-gray-11">
      <Container>
        <div className="flex flex-wrap justify-between gap-x-10 gap-y-7 break-words [&_a:hover]:underline [&_a]:underline-offset-4 [&_a]:py-1 [@media(pointer:coarse)]:[&_a]:py-2.5">
          <Link
            href="/"
            aria-label={header("home")}
            className="w-full self-start sm:w-auto"
          >
            <Image
              src="/brand/icon-light.svg"
              alt=""
              width={36}
              height={44}
              className="dark:hidden"
            />
            <Image
              src="/brand/icon-dark.svg"
              alt=""
              width={36}
              height={44}
              className="hidden dark:block"
            />
          </Link>
          {!!products.length && (
            <div className="flex min-w-0 flex-col items-start gap-1 [@media(pointer:coarse)]:gap-0">
              <strong className="py-1 font-semibold text-gray-12">
                {t("products")}
              </strong>
              {products.map(({ id, name, slug }) => (
                <Link
                  prefetch={false}
                  key={id}
                  href={productLink(slug[locale])}
                  className="max-w-full"
                >
                  {name[locale]}
                </Link>
              ))}
            </div>
          )}
          <div className="flex flex-col items-start gap-1 [@media(pointer:coarse)]:gap-0">
            <strong className="py-1 font-semibold text-gray-12">Pixea</strong>
            <Link
              href={{ pathname: "/auth", query: { tab: "orders" } }}
              prefetch={false}
            >
              {header("accountItems.orders")}
            </Link>
            {about && <Link href="/about">{t("about")}</Link>}
            <PolicyLinks />
            <GuaranteeNotice className="py-1 underline-offset-4 hover:underline [@media(pointer:coarse)]:py-2.5" />
          </div>
          <div className="flex flex-col items-start gap-1 [@media(pointer:coarse)]:gap-0">
            <Link className="font-semibold text-gray-12" href="/contact">
              {t("contact")}
            </Link>
            <SupportLinks />
          </div>
        </div>
        <div className="mt-8 flex items-center justify-between gap-4 border-t border-[var(--line)] pt-4">
          <p className="text-sm">
            © 2025–{new Date().getFullYear()} D.MEDIA, s.r.o.
          </p>
          <ThemeSwitch />
        </div>
      </Container>
    </footer>
  );
}
