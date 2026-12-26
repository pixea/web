import { enabled } from "@/shop/corrections/records";
import StaffHeading from "./heading";
import {
  ChartBarIcon,
  ExclamationCircleIcon,
  GiftIcon,
} from "@heroicons/react/24/outline";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { and, asc, desc, inArray, isNotNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { orders } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import type { Payment } from "@/shop/model";
import { rewardTestsEnabled } from "@/shop/rewards";
import { staff } from "./labels";
import OrdersTable from "./table";

const pageSize = 40;

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ history?: string; page?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  if ((await auth())?.user.role !== "admin") {
    const path = getPathname({ locale, href: "/orders" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const t = staff[locale];
  const rewards = await getTranslations("Rewards");
  const margin = await getTranslations("Margin");
  const query = await searchParams;
  const history = query.history === "1";
  const page =
    query.page && /^[1-9]\d{0,6}$/.test(query.page) ? Number(query.page) : 1;
  const rows = await getDb()
    .select({
      id: orders.id,
      correction: enabled()
        ? sql<
            "waiting" | "submitted" | null
          >`(SELECT case when c.submittedAt IS NULL then 'waiting' else 'submitted' end FROM orderCorrection c WHERE c.orderId="order"."id" ORDER BY c.version DESC LIMIT 1)`
        : sql<null>`null`,
      reference: orders.reference,
      total: orders.total,
      paid: orders.paid,
      created: orders.created,
      status: orders.status,
      cancelledAt: orders.cancelledAt,
      payment: sql<Payment>`json_extract(${orders.snapshot}, '$.checkout.payment')`,
    })
    .from(orders)
    .where(
      and(
        history
          ? sql`(${orders.status}='delivered' OR ${orders.cancelledAt} IS NOT NULL)`
          : inArray(orders.status, [
              "new",
              "processed",
              "prepared",
              "delivery",
            ]),
        history ? undefined : sql`${orders.cancelledAt} IS NULL`,
        isNotNull(orders.snapshot),
        isNotNull(orders.reference),
        isNotNull(orders.total),
      ),
    )
    .orderBy(
      ...(history
        ? [desc(orders.created), desc(orders.id)]
        : [
            sql`case ${orders.status} when 'new' then 0 when 'processed' then 1 when 'prepared' then 2 else 3 end`,
            asc(orders.created),
            asc(orders.id),
          ]),
    )
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);

  const pageLink = (n: number) => ({
    pathname: "/orders" as const,
    query: { page: n, history: history ? "1" : undefined },
  });
  return (
    <Container className="w-full" size="3" mt="5">
      <StaffHeading title={t.title}>
        <nav
          aria-label="Admin"
          className="flex flex-wrap items-center gap-x-5 text-sm font-medium text-blue-11 [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1.5 [&_a]:py-2 hover:[&_a]:underline"
        >
          <Link prefetch={false} href="/orders/attention">
            <ExclamationCircleIcon className="size-5" />
            {locale === "sk" ? "Na riešenie" : "Needs attention"}
          </Link>
          <Link prefetch={false} href="/margin">
            <ChartBarIcon className="size-5" />
            {margin("title")}
          </Link>
          {rewardTestsEnabled() && (
            <Link prefetch={false} href="/rewards">
              <GiftIcon className="size-5" />
              {rewards("title")}
            </Link>
          )}
        </nav>
      </StaffHeading>
      <nav
        aria-label={t.title}
        className="mt-4 flex gap-7 border-b border-gray-6"
      >
        {[false, true].map((value) => (
          <Link
            key={String(value)}
            href={{ pathname: "/orders", query: value ? { history: "1" } : {} }}
            aria-current={value === history ? "page" : undefined}
            prefetch={false}
            className="py-3 font-medium text-gray-11 hover:text-blue-11 aria-[current=page]:border-b-2 aria-[current=page]:border-blue-9 aria-[current=page]:text-blue-11"
          >
            {value ? t.history : t.pending}
          </Link>
        ))}
      </nav>
      {rows.length ? (
        <OrdersTable rows={rows.slice(0, pageSize)} locale={locale} />
      ) : (
        <p className="py-8">{history ? t.noHistory : t.empty}</p>
      )}
      <nav
        aria-label={`${t.previous} / ${t.next}`}
        className="mt-4 flex justify-between text-blue-11"
      >
        {page > 1 && <Link href={pageLink(page - 1)}>{t.previous}</Link>}
        {rows.length > pageSize && (
          <Link className="ml-auto" prefetch={false} href={pageLink(page + 1)}>
            {t.next}
          </Link>
        )}
      </nav>
    </Container>
  );
}
