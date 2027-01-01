import { Action, Card, PageHeading, Stats } from "@/components/workspace-ui";
import Trial from "./trial";
import { can } from "@/lib/acl";
import { FieldLabel } from "@/components/field-label";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { MarginLevel } from "@/components/margin-level";
import { readPreferences } from "@/shop/settings/preferences";
import { margin, marginReport, pageSize, type MarginRow } from "@/shop/margin";
import { staff } from "@/shop/staff-labels";

const fieldClass = "input min-w-0 font-normal";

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
  const { margin: limits } = await readPreferences(getDb().$client);
  const filter = report?.filter;
  const page = report?.page ?? 1;
  const sk = locale === "sk";
  const sum = report && margin(report.total);
  const costless = report ? report.total.items - report.total.recorded : 0;
  const compared = [...(report?.products ?? [])].sort(
    (a, b) => (b.revenue ?? 0) - (a.revenue ?? 0),
  );
  const most = Math.max(0, ...compared.map(({ revenue }) => revenue ?? 0));
  const tried = compared.flatMap((item) =>
    margin(item)?.ratio !== null && margin(item)
      ? [
          {
            id: item.id,
            label: item.label,
            revenue: item.revenue!,
            actual: item.actual!,
          },
        ]
      : [],
  );
  const view = report?.showWaste
    ? "waste"
    : report?.missing
      ? "missing"
      : "all";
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
        className="grid gap-3 border-b border-[var(--line)] py-4 [overflow-wrap:anywhere] sm:grid-cols-[1fr_3fr]"
      >
        {order(r.id, r.label, r.supplied)}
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
                    <span className="ml-2 sm:ml-0 sm:mt-1 sm:block">
                      <MarginLevel ratio={value.ratio} limits={limits} />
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
      <PageHeading title={t("title")} />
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
        <Action className="max-[370px]:col-span-2" type="submit">
          {t("apply")}
        </Action>
      </form>
      {!report ? (
        <p role="alert">{t("invalid")}</p>
      ) : (
        <>
          {report.total.items ? (
            <>
              <Stats
                items={[
                  {
                    label: t("sales"),
                    value:
                      report.total.revenue === null
                        ? t(report.total.unmatched ? "check" : "unsplit")
                        : money(report.total.revenue, locale),
                    tone: report.total.revenue === null ? "waste" : undefined,
                    hint: report.total.correction
                      ? t("credit", {
                          amount: money(report.total.correction, locale),
                        })
                      : undefined,
                  },
                  {
                    label: sk ? "Minutý materiál" : "Material used",
                    value:
                      report.total.actual === null
                        ? "—"
                        : money(report.total.actual, locale),
                    hint:
                      report.total.estimated === null
                        ? undefined
                        : (sk ? "odhad " : "estimate ") +
                          money(report.total.estimated, locale),
                  },
                  {
                    label: sk ? "Zostalo po materiáli" : "Left after materials",
                    value: sum ? money(sum.cents, locale) : t("incomplete"),
                    hint:
                      sum && sum.ratio !== null ? (
                        <MarginLevel ratio={sum.ratio} limits={limits} />
                      ) : undefined,
                  },
                  {
                    label: sk ? "Položky bez nákladu" : "Items without a cost",
                    value: costless,
                    tone: costless ? "waste" : undefined,
                    hint: costless
                      ? sk
                        ? "marža nie je úplná"
                        : "the margin isn’t complete"
                      : sk
                        ? "nič nechýba"
                        : "nothing missing",
                  },
                ]}
              />
              <div>
                {report.total.legacy > 0 && (
                  <p className="py-2 text-sm text-gray-11">
                    {t("legacy", { count: report.total.legacy })}
                  </p>
                )}
                {report.total.unmatched > 0 && (
                  <p className="py-2 text-sm text-[var(--warn)]">
                    {t("mismatch")}
                  </p>
                )}
                {(report.total.revenue === null ||
                  (!filter?.product &&
                    report.products.some((p) => p.revenue === null))) &&
                  !report.total.unmatched && (
                    <p className="py-2 text-sm text-[var(--warn)]">
                      {t("allocation")}
                    </p>
                  )}
              </div>
              {!filter?.product && (
                <div className="my-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
                  <Card title={sk ? "Podľa produktu" : "By product"}>
                    <ul className="grid gap-4">
                      {compared.map((item) => {
                        const value = margin(item);
                        return (
                          <li key={item.id} className="grid gap-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-x-4">
                              <strong className="font-semibold">
                                {item.label}
                              </strong>
                              <span className="flex items-center gap-3 tabular-nums">
                                {item.revenue === null
                                  ? t(item.unmatched ? "check" : "unsplit")
                                  : money(item.revenue, locale)}
                                {value && value.ratio !== null ? (
                                  <MarginLevel
                                    ratio={value.ratio}
                                    limits={limits}
                                  />
                                ) : (
                                  <span className="text-[var(--muted)]">
                                    {t("incomplete")}
                                  </span>
                                )}
                              </span>
                            </div>
                            <div
                              aria-hidden
                              className="h-2.5 overflow-hidden rounded-full bg-[var(--surface)]"
                            >
                              <div
                                className="h-full rounded-full bg-[var(--action)]"
                                style={{
                                  width: `${most ? (100 * (item.revenue ?? 0)) / most : 0}%`,
                                }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="text-sm text-[var(--muted)]">
                      {sk
                        ? "Dĺžka pásu ukazuje tržby, farba čísla maržu."
                        : "The bar shows sales, the coloured number the margin."}
                    </p>
                  </Card>
                  {tried.length > 0 && (
                    <Trial products={tried} limits={limits} />
                  )}
                </div>
              )}
            </>
          ) : (
            <p>{t("emptySales")}</p>
          )}
          {report.waste.jobs > 0 && (
            <div
              data-tone="waste"
              className="card mt-5 !flex flex-wrap items-center justify-between"
            >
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
                  className="text-link"
                >
                  {t("viewWaste", { count: report.waste.jobs })}
                </Link>
              )}
            </div>
          )}
          {(report.total.items > 0 || view !== "all") && (
            <>
              <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2>
                  {report.showWaste
                    ? t("cancelled")
                    : report.missing
                      ? t("incompleteOrders")
                      : sk
                        ? "Objednávky od najnižšej marže"
                        : "Orders by margin, lowest first"}
                </h2>
                {(view !== "all" ||
                  report.total.items > report.total.recorded) && (
                  <Action asChild>
                    <Link
                      prefetch={false}
                      href={link(1, view === "all" ? "missing" : "all")}
                    >
                      {t(view !== "all" ? "allOrders" : "incompleteOrders")}
                    </Link>
                  </Action>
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
      <p className="my-6 max-w-3xl text-sm text-[var(--muted)]">{t("scope")}</p>
    </Container>
  );
}
