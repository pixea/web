import { enabled } from "@/shop/corrections/records";
import { LiveRefresh } from "@/components/live-refresh";
import OrderSearch from "./search";
import StaffHeading from "./heading";
import { Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { stages } from "@/shop/attention";
import { copy } from "@/shop/copy";
import { listStaffOrders } from "@/shop/staff-orders";
import { staff } from "@/shop/staff-labels";
import OrdersTable from "./table";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ history?: string; page?: string; stage?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  const query = await searchParams;
  const history = query.history === "1";
  const page =
    query.page && /^[1-9]\d{0,6}$/.test(query.page) ? Number(query.page) : 1;
  const stage = history ? undefined : stages.find((s) => s === query.stage);
  const result = await listStaffOrders(getDb().$client, (await auth())?.user, {
    history,
    page,
    stage,
    corrections: enabled(),
  });
  if (!result) {
    const path = getPathname({ locale, href: "/orders" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const { orders: rows, nextPage } = result;
  const t = staff[locale];

  const pageLink = (n: number) => ({
    pathname: "/orders" as const,
    query: { page: n, stage, history: history ? "1" : undefined },
  });
  return (
    <Container className="w-full" mt="5">
      <LiveRefresh />
      <StaffHeading title={t.title} />
      <OrderSearch locale={locale}>
        <nav
          aria-label={t.title}
          className="mt-4 flex gap-7 border-b border-gray-6"
        >
          {[false, true].map((value) => (
            <Link
              key={String(value)}
              href={{
                pathname: "/orders",
                query: value ? { history: "1" } : {},
              }}
              aria-current={value === history ? "page" : undefined}
              prefetch={false}
              className="py-3 font-medium text-gray-11 hover:text-blue-11 aria-[current=page]:border-b-2 aria-[current=page]:border-blue-9 aria-[current=page]:text-blue-11"
            >
              {value ? t.history : t.pending}
            </Link>
          ))}
        </nav>
        {!history && (stage || page > 1 || nextPage !== null) && (
          <nav
            className="mt-4 flex flex-wrap gap-1 text-sm font-medium"
            aria-label={t.stage}
          >
            {[undefined, ...stages].map((value) => (
              <Link
                key={value ?? "all"}
                prefetch={false}
                href={{ pathname: "/orders", query: { stage: value } }}
                aria-current={value === stage ? "page" : undefined}
                className="rounded-3 px-3 py-2 text-gray-11 hover:bg-gray-3 aria-[current=page]:bg-blue-3 aria-[current=page]:text-blue-11"
              >
                {value ? copy[locale].status[value] : t.all}
              </Link>
            ))}
          </nav>
        )}
        {rows.length ? (
          <OrdersTable rows={rows} locale={locale} />
        ) : (
          <p className="py-8">
            {history ? t.noHistory : stage ? t.noStage : t.empty}
          </p>
        )}
        <nav
          aria-label={`${t.previous} / ${t.next}`}
          className="mt-4 flex justify-between text-blue-11"
        >
          {page > 1 && (
            <Link prefetch={false} href={pageLink(page - 1)}>
              {t.previous}
            </Link>
          )}
          {nextPage !== null && (
            <Link
              className="ml-auto"
              prefetch={false}
              href={pageLink(nextPage)}
            >
              {t.next}
            </Link>
          )}
        </nav>
      </OrderSearch>
    </Container>
  );
}
