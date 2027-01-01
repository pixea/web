import { can } from "@/lib/acl";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { reviewLimit, reviewQueue } from "@/shop/feedback";
import StaffHeading from "../heading";
import { staff } from "@/shop/staff-labels";
import Form from "./form";

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  const user = (await auth())?.user;
  if (!can(user, "backOffice") || !user.id) {
    const path = getPathname({ locale, href: "/orders/feedback" });
    redirect("/" + locale + "/auth?" + new URLSearchParams({ redirect: path }));
  }
  const t = await getTranslations("Feedback");
  const s = staff[locale];
  const query = await searchParams;
  const page =
    query.page && /^[1-9]\d{0,6}$/.test(query.page) ? Number(query.page) : 1;
  const { results } = await reviewQueue(getDb().$client, user.id, page);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  return (
    <Container className="w-full" mt="5">
      <StaffHeading
        title={t("title")}
        back={{ href: "/orders", label: s.title }}
      />
      {results.some((r) => !r.excerpt) && (
        <p className="mt-3 text-sm text-gray-11">{t("instructions")}</p>
      )}
      {results.slice(0, reviewLimit).map((row) => (
        <section
          key={row.orderId + ":" + row.revision}
          className="space-y-2 border-b border-gray-6 py-5"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-11">
            <Link
              className="inline-flex min-h-10 items-center text-base font-medium text-blue-11 hover:underline"
              prefetch={false}
              href={{ pathname: "/orders/[id]", params: { id: row.orderId } }}
            >
              #{row.reference}
            </Link>
            <time dateTime={row.consentedAt}>
              {date.format(new Date(row.consentedAt))}
            </time>
            <span>{row.locale.toUpperCase()}</span>
            {row.excerpt && (
              <Link
                prefetch={false}
                locale={row.locale}
                href="/contact"
                className="text-green-11 hover:underline"
              >
                {t("published")}
              </Link>
            )}
          </div>
          <Form
            id={row.orderId}
            revision={row.revision}
            response={row.response}
            excerpt={row.excerpt}
          />
        </section>
      ))}
      {!results.length && <p className="my-5">{t("empty")}</p>}
      <nav className="my-5 flex justify-between text-blue-11">
        {page > 1 && (
          <Link
            href={{ pathname: "/orders/feedback", query: { page: page - 1 } }}
          >
            {s.previous}
          </Link>
        )}
        {results.length > reviewLimit && (
          <Link
            className="ml-auto"
            href={{ pathname: "/orders/feedback", query: { page: page + 1 } }}
          >
            {s.next}
          </Link>
        )}
      </nav>
    </Container>
  );
}
