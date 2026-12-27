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
import { staff } from "../orders/labels";

const fieldClass =
  "h-10 min-w-0 max-w-full rounded-3 border border-gray-7 bg-panel-solid px-2 text-base font-normal";
export default async function MarginPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    product?: string;
    missing?: string;
    page?: string;
  }>;
}) {
  const locale = (await getLocale()) as Locales;
  if ((await auth())?.user.role !== "admin") {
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
  const number = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  const link = (page: number, missing = report?.missing) => ({
    pathname: "/margin" as const,
    query: { ...filter, page, ...(missing && { missing: "1" }) },
  });
  function row(r: MarginRow) {
    const value = margin(r);
    const cost = (amount: number | null, count: number) =>
      amount === null ? (
        materials("missing")
      ) : (
        <>
          {" "}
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
        className={`grid gap-3 border-b border-gray-6 px-3 py-4 sm:grid-cols-[1fr_3fr] ${r.kind === "total" ? "bg-blue-2 text-blue-12" : ""}`}
      >
        {r.kind === "order" ? (
          <div>
            <a
              href={
                getPathname({
                  locale,
                  href: { pathname: "/orders/[id]", params: { id: r.id } },
                }) + "#materials"
              }
              className="inline-flex min-h-10 items-center font-medium text-blue-11 hover:underline"
            >
              #{r.label}
            </a>
            <time
              dateTime={r.created}
              className="ml-3 text-sm text-gray-11 sm:ml-0 sm:block"
            >
              {date.format(new Date(r.created))}
            </time>
          </div>
        ) : (
          <strong className="break-words">
            {r.kind === "product" ? r.label : t("total")}
          </strong>
        )}
        <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums sm:grid-cols-4 sm:text-right">
          <div>
            <dt className="text-gray-11 sm:sr-only">{t("sales")}</dt>
            <dd>{money(r.revenue, locale)}</dd>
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
    <Container className="w-full" size="3" mt="5">
      <StaffHeading
        back={{ href: "/orders", label: s.title }}
        title={t("title")}
      />
      <p className="mt-2 text-sm text-gray-11">{t("scope")}</p>
      <form className="my-6 grid grid-cols-2 items-end gap-3 text-sm font-medium sm:grid-cols-[1fr_1fr_1.5fr_auto]">
        {report?.missing && <input type="hidden" name="missing" value="1" />}
        {(["from", "to"] as const).map((key) => (
          <label key={key} className="grid min-w-0 gap-1.5">
            {t(key)}
            <input
              type="date"
              name={key}
              required
              className={fieldClass}
              defaultValue={filter?.[key]}
            />
          </label>
        ))}
        <label className="grid min-w-0 gap-1.5">
          {t("product")}
          <select
            name="product"
            className={fieldClass}
            defaultValue={filter?.product}
          >
            <option value="">{t("all")}</option>
            {report?.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            {filter?.product &&
              !report?.products.some((p) => p.id === filter.product) && (
                <option value={filter.product}>{t("unsold")}</option>
              )}
          </select>
        </label>
        <Button size="3" type="submit">
          {t("apply")}
        </Button>
      </form>
      {!report ? (
        <p role="alert">{t("invalid")}</p>
      ) : !report.total.items ? (
        <p>{t("empty")}</p>
      ) : (
        <>
          {columns}
          {row(report.total)}
          {report.total.legacy > 0 && (
            <p className="py-2 text-sm text-gray-11">
              {t("legacy", { count: report.total.legacy })}
            </p>
          )}
          {!filter?.product && report.products.map(row)}
          <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-2">
            <Heading as="h2" size="5">
              {report.missing ? t("incompleteOrders") : s.title}
            </Heading>
            {(report.missing || report.total.items > report.total.recorded) && (
              <Button asChild size="3" variant="soft">
                <Link prefetch={false} href={link(1, !report.missing)}>
                  {t(report.missing ? "allOrders" : "incompleteOrders")}
                </Link>
              </Button>
            )}
          </div>
          {report.orders.length ? columns : <p>{t("empty")}</p>}
          {report.orders.slice(0, pageSize).map(row)}
          <nav className="my-4 flex justify-between text-blue-11">
            {page > 1 && (
              <Link prefetch={false} href={link(page - 1)}>
                {s.previous}
              </Link>
            )}
            {report.orders.length > pageSize && (
              <Link prefetch={false} className="ml-auto" href={link(page + 1)}>
                {s.next}
              </Link>
            )}
          </nav>
        </>
      )}
    </Container>
  );
}
