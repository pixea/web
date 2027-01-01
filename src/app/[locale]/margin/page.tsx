import { can } from "@/lib/acl";
import { FieldLabel } from "@/components/field-label";
import StaffHeading from "../orders/heading";
import { Button, Container, Heading } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { margin, marginReport, pageSize, type MarginRow } from "@/shop/margin";
import { staff } from "@/shop/staff-labels";

const fieldClass =
  "h-11 min-w-0 max-w-full rounded-3 border border-gray-7 bg-panel-solid px-2 text-base font-normal";

export default async function MarginPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    product?: string;
    missing?: string;
    waste?: string;
    page?: string;
  }>;
}) {
  const locale = (await getLocale()) as Locales;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({ locale, href: "/margin" });
    redirect("/" + locale + "/auth?" + new URLSearchParams({ redirect: path }));
  }
  const t = await getTranslations("Margin");
  const materials = await getTranslations("Materials");
  const s = staff[locale];
  const report = await marginReport(
    getDb().$client,
    locale,
    await searchParams,
  );
  const filter = report?.filter;
  const page = report?.page ?? 1;
  const view = report?.showWaste
    ? "waste"
    : report?.missing
      ? "missing"
      : "all";
  const number = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  const link = (page: number, mode: typeof view = view) => ({
    pathname: "/margin" as const,
    query: { ...filter, page, ...(mode !== "all" && { [mode]: "1" }) },
  });
  function order(id: string, label: string, when: string | number) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 sm:block">
        <a
          href={
            getPathname({
              locale,
              href: { pathname: "/orders/[id]", params: { id } },
            }) + "#materials"
          }
          className="inline-flex min-h-10 items-center font-medium text-blue-11 hover:underline"
        >
          #{label}
        </a>
        <time
          dateTime={
            typeof when === "string" ? when : new Date(when).toISOString()
          }
          className="text-sm text-gray-11 sm:block"
        >
          {date.format(new Date(when))}
        </time>
      </div>
    );
  }
  function row(r: MarginRow) {
    const value = margin(r);
    const cost = (amount: number | null, count: number) =>
      amount === null ? (
        materials("missing")
      ) : (
        <>
          {money(amount, locale)}
          {count !== r.items && (
            <small className="block text-yellow-12">
              {materials("partial", { count, total: r.items })}
            </small>
          )}
        </>
      );
    return (
      <div
        key={r.kind + r.id}
        className={`grid gap-3 border-b border-gray-6 px-3 py-4 [overflow-wrap:anywhere] sm:grid-cols-[1fr_3fr] ${r.kind === "total" ? "bg-blue-2 text-blue-12" : ""}`}
      >
        {r.kind === "order" ? (
          order(r.id, r.label, r.supplied)
        ) : (
          <strong>{r.kind === "product" ? r.label : t("total")}</strong>
        )}
        <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums sm:grid-cols-4 sm:text-right">
          <div>
            <dt className="text-gray-11 sm:sr-only">{t("sales")}</dt>
            <dd>
              {r.revenue === null ? (
                <span className="text-yellow-12">
                  {t(r.unmatched ? "check" : "unsplit")}
                </span>
              ) : (
                money(r.revenue, locale)
              )}
              {r.kind === "order" &&
                r.correction !== null &&
                r.correction < 0 && (
                  <small className="block text-gray-11">
                    {t("credit", { amount: money(r.correction, locale) })}
                  </small>
                )}
            </dd>
          </div>
          <div>
            <dt className="text-gray-11 sm:sr-only">{materials("estimate")}</dt>
            <dd>{cost(r.estimated, r.estimates)}</dd>
          </div>
          <div>
            <dt className="text-gray-11 sm:sr-only">{materials("actual")}</dt>
            <dd>{cost(r.actual, r.recorded)}</dd>
          </div>
          <div>
            <dt className="text-gray-11 sm:sr-only">{t("title")}</dt>
            <dd className="font-semibold">
              {value ? (
                <>
                  {money(value.cents, locale)}
                  {value.ratio !== null && (
                    <span className="ml-1 font-normal text-gray-11 sm:ml-0 sm:block">
                      {number.format(value.ratio)}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-yellow-12">{t("incomplete")}</span>
              )}
            </dd>
          </div>
        </dl>
      </div>
    );
  }
  const columns = (
    <div
      aria-hidden
      className="hidden grid-cols-[1fr_3fr] gap-3 px-3 border-b border-gray-6 pb-2 sm:grid"
    >
      <div className="col-start-2 grid grid-cols-4 items-end gap-3 text-right text-sm text-gray-11">
        <span>{t("sales")}</span>
        <span>{materials("estimate")}</span>
        <span>{materials("actual")}</span>
        <span>{t("title")}</span>
      </div>
    </div>
  );
  return (
    <Container className="w-full" mt="5">
      <StaffHeading
        back={{ href: "/orders", label: s.title }}
        title={t("title")}
      />
      <p className="mt-2 text-sm text-gray-11">{t("scope")}</p>
      <form className="my-6 grid grid-cols-2 items-end gap-3 text-sm font-medium sm:grid-cols-[1fr_1fr_1.5fr_auto]">
        {view !== "all" && <input type="hidden" name={view} value="1" />}
        {(["from", "to"] as const).map((key) => (
          <label key={key} className="grid min-w-0 gap-1.5">
            <FieldLabel required>{t(key)}</FieldLabel>
            <input
              type="date"
              lang={locale === "sk" ? "sk-SK" : "en-GB"}
              name={key}
              required
              className={fieldClass}
              defaultValue={filter?.[key]}
            />
          </label>
        ))}
        <label className="grid min-w-0 gap-1.5 max-[370px]:col-span-2">
          {t("product")}
          <select
            name="product"
            className={fieldClass}
            defaultValue={filter?.product}
          >
            <option value="">{t("all")}</option>
            {report?.options.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
            {filter?.product &&
              !report?.options.some(([id]) => id === filter.product) && (
                <option value={filter.product}>{t("unsold")}</option>
              )}
          </select>
        </label>
        <Button className="max-[370px]:col-span-2" size="3" type="submit">
          {t("apply")}
        </Button>
      </form>
      {!report ? (
        <p role="alert">{t("invalid")}</p>
      ) : (
        <>
          {report.total.items ? (
            <>
              {columns}
              {row(report.total)}
              {!filter?.product && report.products.map(row)}
              {report.total.legacy > 0 && (
                <p className="py-2 text-sm text-gray-11">
                  {t("legacy", { count: report.total.legacy })}
                </p>
              )}
              {report.total.unmatched > 0 && (
                <p className="py-2 text-sm text-yellow-12">{t("mismatch")}</p>
              )}
              {(report.total.revenue === null ||
                (!filter?.product &&
                  report.products.some((p) => p.revenue === null))) &&
                !report.total.unmatched && (
                  <p className="py-2 text-sm text-yellow-12">
                    {t("allocation")}
                  </p>
                )}
            </>
          ) : (
            <p>{t("emptySales")}</p>
          )}
          {report.waste.jobs > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-3 bg-gray-2 px-3 py-3">
              <div>
                <strong>
                  {t("waste")} · {money(report.waste.actual, locale)}
                </strong>
                <p className="mt-1 text-sm text-gray-11">{t("wasteScope")}</p>
              </div>
              {!report.showWaste && (
                <Link
                  prefetch={false}
                  href={link(1, "waste")}
                  className="inline-flex min-h-10 items-center text-sm font-medium text-blue-11 hover:underline"
                >
                  {t("viewWaste", { count: report.waste.jobs })}
                </Link>
              )}
            </div>
          )}
          {(report.total.items > 0 || view !== "all") && (
            <>
              <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-2">
                <Heading as="h2" size="5">
                  {report.showWaste
                    ? t("cancelled")
                    : report.missing
                      ? t("incompleteOrders")
                      : s.title}
                </Heading>
                {(view !== "all" ||
                  report.total.items > report.total.recorded) && (
                  <Button asChild size="3" variant="soft">
                    <Link
                      prefetch={false}
                      href={link(1, view === "all" ? "missing" : "all")}
                    >
                      {t(view !== "all" ? "allOrders" : "incompleteOrders")}
                    </Link>
                  </Button>
                )}
              </div>
              {report.showWaste ? (
                <>
                  {report.cancelled.slice(0, pageSize).map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 border-b border-gray-6 px-3 py-3"
                    >
                      {order(r.id, r.label, r.cancelledAt)}
                      <strong className="tabular-nums">
                        {money(r.actual, locale)}
                      </strong>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  {report.orders.length > 0 && columns}
                  {report.orders.slice(0, pageSize).map(row)}
                </>
              )}
              {!report.orders.length && !report.cancelled.length && (
                <p>{t("empty")}</p>
              )}
              <nav className="my-4 flex justify-between text-blue-11">
                {page > 1 && (
                  <Link prefetch={false} href={link(page - 1)}>
                    {s.previous}
                  </Link>
                )}
                {(report.orders.length > pageSize ||
                  report.cancelled.length > pageSize) && (
                  <Link
                    prefetch={false}
                    className="ml-auto"
                    href={link(page + 1)}
                  >
                    {s.next}
                  </Link>
                )}
              </nav>
            </>
          )}
        </>
      )}
    </Container>
  );
}
