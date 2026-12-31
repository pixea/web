import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { cache } from "react";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getCatalog } from "@/lib/catalog";
import { policyPage, type PageName } from "@/lib/policies";
import { policies } from "@/lib/shop-content";
import { contactLinks } from "@/lib/shop-details";
import { getShop } from "@/db/shop";

export const readPage = cache(async (page: PageName) => {
  const locale = (await getLocale()) as Locales;
  return policyPage(page, locale);
});

export async function SupportLinks({ orderId }: { orderId?: string }) {
  const locale = (await getLocale()) as Locales;
  return contactLinks(await getShop(), locale, orderId).map(
    ({ label, href }) => (
      <a
        key={href}
        className="inline-flex min-h-11 items-center whitespace-nowrap underline underline-offset-4"
        href={href}
      >
        {label}
      </a>
    ),
  );
}

export async function PolicyLinks() {
  const t = await getTranslations("Shop");
  return Promise.all(
    policies.map(async (page) =>
      (await readPage(page)) ? (
        <Link key={page} className="hover:underline" href={`/${page}` as const}>
          {t(page)}
        </Link>
      ) : null,
    ),
  );
}

export async function ShopInfo({ page }: { page: PageName }) {
  const t = await getTranslations("Shop");
  const { content, draft } = (await readPage(page)) ?? {};
  const canOrder = page === "about" && (await getCatalog()).length > 0;
  return (
    <Container className="w-full">
      <div className="grid gap-x-16 gap-y-10 break-words py-4 md:py-10 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <article className="min-w-0">
          <h1 className="display">{t(page)}</h1>
          {draft && <p className="panel mt-4 font-medium">{t("draft")}</p>}
          {content ? (
            <div className="mt-6 space-y-4 leading-relaxed [&_a]:text-[var(--link)] [&_a]:underline [&_h2]:pt-3 [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6">
              {content}
            </div>
          ) : (
            <p className="mt-4 text-[var(--muted)]">{t("unpublished")}</p>
          )}
          {canOrder && (
            <Link href="/order" prefetch={false} className="btn btn-main mt-6">
              {t("start")}
            </Link>
          )}
        </article>
        <aside className="flex flex-col items-start gap-1 border-t border-[var(--line)] pt-6 lg:sticky lg:top-24 lg:self-start lg:border-l lg:border-t-0 lg:pl-8 lg:pt-1">
          <Link
            href="/contact"
            className="inline-flex min-h-11 items-center font-semibold"
          >
            {t("contact")}
          </Link>
          <SupportLinks />
        </aside>
      </div>
    </Container>
  );
}
