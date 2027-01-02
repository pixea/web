import { Action, PageHeading } from "@/components/workspace-ui";
import { enabled } from "@/shop/corrections/records";
import { LiveRefresh } from "@/components/live-refresh";
import OrderSearch from "./search";
import { Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { can } from "@/lib/acl";
import { copy } from "@/shop/copy";
import { orderList, stageCounts, tabs } from "@/shop/order-list";
import { orderFilters, type OrderQuery } from "@/shop/order-query";
import { sendsMail } from "@/shop/mail";
import { staff } from "@/shop/staff-labels";
import { Filters } from "./filters";
import SavedViews from "./saved-views";
import OrdersTable from "./table";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<OrderQuery>;
}) {
  const locale = (await getLocale()) as Locales;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({ locale, href: "/orders" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const sk = locale === "sk";
  const query = await searchParams;
  const filters = orderFilters(query);
  const page =
    query.page && /^[1-9]\d{0,6}$/.test(query.page) ? Number(query.page) : 1;
  const db = getDb();
  const [{ rows, next }, counts, products] = await Promise.all([
    orderList(db.$client, filters, locale, { page, corrections: enabled() }),
    stageCounts(db.$client, filters),
    db.query.products.findMany({ columns: { id: true, name: true } }),
  ]);
  const t = staff[locale];
  const { tab, ...narrow } = filters;
  const narrowed = Object.values(narrow).some(Boolean);
  const stage = (value: string) => (value === "open" ? undefined : value);
  // Across all stages only when coming from one customer.
  const shownTabs = tabs.filter((value) => value !== "any" || narrow.customer);
  const names = {
    any: sk ? "Všetky" : "All",
    ...copy[locale].status,
    open: sk ? "Otvorené" : "Open",
    prepared: sk ? "Pripravené" : "Ready",
    delivered: sk ? "Doručené" : "Delivered",
    cancelled: sk ? "Zrušené" : "Cancelled",
  };
  const link = (to: { stage?: string; page?: number }) => ({
    pathname: "/orders" as const,
    query: { ...narrow, ...to },
  });
  const exported = new URLSearchParams(
    Object.entries({ ...narrow, stage: stage(tab), locale }).filter(
      (entry): entry is [string, string] => !!entry[1],
    ),
  );
  return (
    <Container className="w-full" mt="5">
      <LiveRefresh />
      <PageHeading title={t.title}>
        <Action asChild>
          <a href={"/api/staff/orders?" + exported} download>
            {sk ? "Exportovať" : "Export"}
          </a>
        </Action>
      </PageHeading>
      <OrderSearch locale={locale}>
        <nav aria-label={t.stage} className="tabs mt-4">
          {shownTabs.map((value) => (
            <Link
              key={value}
              prefetch={false}
              href={link({ stage: stage(value) })}
              aria-current={value === tab ? "page" : undefined}
            >
              {names[value]}
              {counts[value] ? " " + counts[value] : ""}
            </Link>
          ))}
        </nav>
        <Filters
          value={narrow}
          stage={stage(tab)}
          sk={sk}
          products={products
            .map(({ id, name }) => ({ id, name: name[locale] }))
            .sort((a, b) => a.name.localeCompare(b.name, locale))}
        />
        <SavedViews
          key={JSON.stringify(filters)}
          query={Object.fromEntries(
            Object.entries({ ...narrow, stage: stage(tab) }).filter(
              (entry): entry is [string, string] => !!entry[1],
            ),
          )}
          filtered={narrowed}
          sk={sk}
        />
        {narrow.customer && rows[0] && (
          <p className="mb-3 font-semibold">
            {(sk ? "Zákazník: " : "Customer: ") + rows[0].name}
          </p>
        )}
        {rows.length ? (
          <OrdersTable
            key={tab}
            rows={rows}
            locale={locale}
            sends={sendsMail()}
          />
        ) : (
          <p className="py-8 text-[var(--muted)]">
            {narrowed
              ? sk
                ? "Filtru nezodpovedá žiadna objednávka."
                : "No orders match the filters."
              : tab === "open"
                ? t.empty
                : t.noStage}
          </p>
        )}
        <nav
          aria-label={`${t.previous} / ${t.next}`}
          className="my-5 flex justify-between"
        >
          {page > 1 && (
            <Link
              prefetch={false}
              className="text-link"
              href={link({ stage: stage(tab), page: page - 1 })}
            >
              {t.previous}
            </Link>
          )}
          {next && (
            <Link
              className="text-link ml-auto"
              prefetch={false}
              href={link({ stage: stage(tab), page: page + 1 })}
            >
              {t.next}
            </Link>
          )}
        </nav>
      </OrderSearch>
    </Container>
  );
}
