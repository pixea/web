import Image from "next/image";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { ThemeSwitch } from "@/components/theme-switch";
import { Link } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { getCatalog, productLink } from "@/lib/catalog";
import { supportLinks } from "@/lib/support";

export default async function Footer() {
  const [locale, t, header, products] = await Promise.all([
    getLocale() as Promise<Locales>,
    getTranslations("Shop"),
    getTranslations("Header"),
    getCatalog(),
  ]);
  return (
    <footer className="mt-10 border-t border-gray-6 bg-gray-2 px-4 py-9 text-gray-11">
      <Container>
        <div className="flex flex-wrap justify-between gap-x-10 gap-y-7 break-words [&_a:hover]:underline [&_a]:underline-offset-4">
          <div className="flex w-full items-center gap-5 sm:w-auto sm:flex-col sm:items-start">
            <Link href="/" aria-label={header("home")}>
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
            <p className="text-sm">
              © 2025–{new Date().getFullYear()} D.MEDIA, s.r.o.
            </p>
          </div>
          {!!products.length && (
            <div className="flex min-w-0 flex-col items-start gap-2">
              <strong className="font-semibold text-gray-12">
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
          <div className="flex flex-col items-start gap-2">
            <strong className="font-semibold text-gray-12">Pixea</strong>
            <Link
              href={{ pathname: "/auth", query: { tab: "orders" } }}
              prefetch={false}
            >
              {header("accountItems.orders")}
            </Link>
          </div>
          <div className="flex flex-col items-start gap-2">
            <Link className="font-semibold text-gray-12" href="/contact">
              {t("contact")}
            </Link>
            {supportLinks(locale).map(({ label, href }) => (
              <a key={href} href={href} className="whitespace-nowrap underline">
                {label}
              </a>
            ))}
          </div>
        </div>
        <div className="mt-8 border-t border-gray-6 pt-5">
          <ThemeSwitch />
        </div>
      </Container>
    </footer>
  );
}
