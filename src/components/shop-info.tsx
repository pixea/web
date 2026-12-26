import { Button } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { cache } from "react";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/routing";
import { getCatalog } from "@/lib/catalog";
import { approvedPage, contactDetails, policies } from "@/lib/shop-content";
import en from "../../content/en.json";
import sk from "../../content/sk.json";
import contact from "../../content/contact.json";

const pages = { en, sk };
const { email, phone } = contactDetails(contact);

export const readPage = cache(async (page: keyof typeof en) => {
  const locale = (await getLocale()) as Locales;
  return approvedPage(pages[locale][page]);
});

export function SupportLinks({ orderId }: { orderId?: string }) {
  const subject = orderId
    ? "?subject=" + encodeURIComponent("Pixea " + orderId)
    : "";
  return (
    <>
      {email && (
        <a
          className="underline underline-offset-4"
          href={`mailto:${email}${subject}`}
        >
          {email}
        </a>
      )}
      {phone && (
        <a
          className="underline underline-offset-4"
          href={`tel:${phone.replaceAll(" ", "")}`}
        >
          {phone}
        </a>
      )}
    </>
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

export async function ShopInfo({
  page,
}: {
  page: keyof typeof en | "contact";
}) {
  const t = await getTranslations("Shop");
  const content = page === "contact" ? null : await readPage(page);
  const canOrder = page === "about" && (await getCatalog()).length > 0;
  return (
    <article className="my-8 w-full max-w-2xl break-words md:my-16">
      <h1 className="text-4xl font-semibold tracking-tight">{t(page)}</h1>
      {content ? (
        <div className="mt-6 space-y-4 text-lg leading-relaxed [&_a]:text-blue-11 [&_a]:underline [&_h2]:pt-3 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6">
          {content}
        </div>
      ) : (
        <p className="mt-4 text-lg text-gray-11">
          {page !== "contact"
            ? t("unpublished")
            : email || phone
              ? t("contactOrder")
              : t("unavailable")}
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 text-lg">
        {canOrder && (
          <Button size="3" asChild>
            <Link href="/order" prefetch={false}>
              {t("start")}
            </Link>
          </Button>
        )}
        <SupportLinks />
      </div>
    </article>
  );
}
