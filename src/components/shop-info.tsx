import { getLocale, getTranslations } from "next-intl/server";
import { cache } from "react";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getCatalog } from "@/lib/catalog";
import { policyPage, type PageName } from "@/lib/policies";
import { policies } from "@/lib/shop-content";
import { supportLinks } from "@/lib/support";

export const readPage = cache(async (page: PageName) => {
  const locale = (await getLocale()) as Locales;
  return policyPage(page, locale);
});

export async function SupportLinks({ orderId }: { orderId?: string }) {
  const locale = (await getLocale()) as Locales;
  return supportLinks(locale, orderId).map(({ label, href }) => (
    <a
      key={href}
      className="inline-flex min-h-11 items-center whitespace-nowrap underline underline-offset-4"
      href={href}
    >
      {label}
    </a>
  ));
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
    <article className="my-8 w-full max-w-2xl break-words md:my-16">
      <h1>{t(page)}</h1>
      {draft && <p className="panel mt-4 font-medium">{t("draft")}</p>}
      {content ? (
        <div className="mt-6 space-y-4 leading-relaxed [&_a]:text-[var(--link)] [&_a]:underline [&_h2]:pt-3 [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6">
          {content}
        </div>
      ) : (
        <p className="mt-4 text-[var(--muted)]">{t("unpublished")}</p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        {canOrder && (
          <Link href="/order" prefetch={false} className="btn btn-main">
            {t("start")}
          </Link>
        )}
        <SupportLinks />
      </div>
    </article>
  );
}
