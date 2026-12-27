import { seller } from "@/lib/seller";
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
        <div className="mt-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-t border-[var(--line)] pt-4">
          <details className="group min-w-0 text-sm">
            <summary className="group/summary flex min-h-11 w-fit cursor-pointer list-none flex-wrap items-center gap-x-3 py-2 [&::-webkit-details-marker]:hidden">
              <span>
                © 2025–{new Date().getFullYear()} {seller.name}
              </span>
              <span className="text-[0.8125rem] underline underline-offset-4 group-hover/summary:text-gray-12">
                <span className="group-open:hidden">{t("companyMore")}</span>
                <span className="hidden group-open:inline">
                  {t("companyLess")}
                </span>
              </span>
            </summary>
            <div className="mt-2 grid gap-1 pb-2 [overflow-wrap:anywhere]">
              <strong className="text-gray-12">
                {locale === "sk" ? "Predávajúci" : "Seller"} · {seller.name}
              </strong>
              <p>
                {seller.street}, {seller.zip} {seller.city},{" "}
                {locale === "sk" ? "Slovensko" : "Slovakia"}
              </p>
              <p>
                IČO {seller.companyId} · DIČ {seller.taxId} · IČ DPH{" "}
                {seller.vatId}
              </p>
              <a
                className="w-fit underline underline-offset-4"
                href="https://www.orsr.sk/vypis.asp?ID=11006&SID=8&P=0"
              >
                {seller.register}
              </a>
            </div>
          </details>
          <div className="ml-auto flex min-h-11 items-center">
            <ThemeSwitch />
          </div>
        </div>
      </Container>
    </footer>
  );
}
