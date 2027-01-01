import { Container } from "@radix-ui/themes";
import { DateTime } from "luxon";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import { can } from "@/lib/acl";
import { money } from "@/shop/copy";
import { stockHistory, stockReport, wasted, type StockRow } from "@/shop/stock";
import { plural } from "@/utils/plural";
import { CopyList, EditSupply, Ordered, StockForm } from "./forms";

export default async function MaterialsPage({
  searchParams,
}: {
  searchParams: Promise<{ do?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({ locale, href: "/materials" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const sk = locale === "sk";
  const action = (await searchParams).do;
  const db = getDb().$client;
  const now = DateTime.now().setZone("Europe/Bratislava");
  const month = now.startOf("month");
  const [rows, waste, before, history] = await Promise.all([
    stockReport(db, now.toMillis()),
    wasted(db, month.toMillis(), now.toMillis() + 1),
    wasted(db, month.minus({ months: 1 }).toMillis(), month.toMillis()),
    stockHistory(db),
  ]);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const price = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 4,
  });
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "numeric",
    timeZone: "Europe/Bratislava",
  });
  const amount = (value: number, { unit }: { unit: string }) =>
    `${number.format(value)} ${unit}`;
  const lasts = (days: number) =>
    days < 14
      ? sk
        ? plural(days, "deň", "dni", "dní")
        : plural(days, "day", "days")
      : days > 365
        ? sk
          ? "vyše roka"
          : "over a year"
        : sk
          ? plural(Math.floor(days / 7), "týždeň", "týždne", "týždňov")
          : plural(Math.floor(days / 7), "week", "weeks");
  const state = ({ remaining, low, buy, ordered }: StockRow) =>
    remaining === null ? (
      <Status>{sk ? "Nespočítané" : "Not counted"}</Status>
    ) : low && buy ? (
      <Status tone="warn">{sk ? "Dochádza" : "Running low"}</Status>
    ) : ordered ? (
      <Status tone="info">{sk ? "Objednané" : "Ordered"}</Status>
    ) : (
      <Status tone="ok">{sk ? "Dosť" : "Enough"}</Status>
    );
  const packs = (row: StockRow) =>
    row.pack
      ? `${number.format(row.buy / row.pack)} × ${amount(row.pack, row)}`
      : amount(row.buy, row);

  const shopping = rows.filter(({ low, buy }) => low && buy > 0);
  const coming = rows.filter(({ ordered }) => ordered);
  const suppliers = Object.entries(
    Object.groupBy(shopping, ({ supplier }) => supplier),
  );
  const list = suppliers
    .map(([supplier, items = []]) =>
      [
        supplier && supplier + ":",
        ...items.map((row) => `${packs(row)} ${row.name}`),
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
  const uncounted = rows.filter(({ remaining }) => remaining === null).length;
  const spoiledPrints = sk
    ? plural(waste.prints, "chybná tlač", "chybné tlače", "chybných tlačí")
    : plural(waste.prints, "spoiled print", "spoiled prints");
  const monthName = (at: DateTime) =>
    at.setLocale(locale).toLocaleString({ month: "long" });
  const euros = (cents: number) => money(cents, locale);

  return (
    <Container className="w-full" mt="5">
      <PageHeading title={sk ? "Materiál" : "Materials"}>
        {rows.length > 0 && !action && (
          <>
            <Action asChild>
              <Link
                prefetch={false}
                href={{ pathname: "/materials", query: { do: "count" } }}
              >
                {sk ? "Inventúra" : "Count stock"}
              </Link>
            </Action>
            <Action asChild kind="main">
              <Link
                prefetch={false}
                href={{ pathname: "/materials", query: { do: "delivery" } }}
              >
                {sk ? "Prijať dodávku" : "Receive a delivery"}
              </Link>
            </Action>
          </>
        )}
      </PageHeading>

      {!rows.length ? (
        <Card className="my-5">
          <p>
            {sk
              ? "Najprv pri produktoch zapíšte, koľko materiálu sa na jeden kus minie. Potom tu uvidíte zásoby."
              : "First enter how much material one piece of each product takes. Then your stock shows up here."}
          </p>
          <Action asChild kind="main">
            <Link prefetch={false} href="/products">
              {sk ? "Otvoriť produkty" : "Open products"}
            </Link>
          </Action>
        </Card>
      ) : action === "count" || action === "delivery" ? (
        <StockForm key={action} kind={action} rows={rows} sk={sk} />
      ) : (
        <>
          {uncounted > 0 && (
            <Card tone="task" className="mt-5">
              <p>
                {sk
                  ? `Bez inventúry nevieme, koľko čoho máte. Chýba pri ${plural(uncounted, "materiáli", "materiáloch", "materiáloch")}.`
                  : `Without a count we can’t tell how much you have. It is missing for ${plural(uncounted, "material", "materials")}.`}
              </p>
            </Card>
          )}
          <table className="my-5 block w-full text-left lg:table">
            <thead className="hidden text-sm text-[var(--muted)] lg:table-header-group">
              <tr>
                {(sk
                  ? [
                      "Materiál",
                      "Zostáva",
                      "Vystačí ešte na",
                      "Minie sa za týždeň",
                      "Nákupná cena",
                      "Stav",
                    ]
                  : [
                      "Material",
                      "Left",
                      "Lasts for",
                      "Used per week",
                      "Purchase price",
                      "State",
                    ]
                ).map((label) => (
                  <th key={label} className="py-2 pr-4 font-semibold">
                    {label}
                  </th>
                ))}
                <th>
                  <span className="sr-only">{sk ? "Úpravy" : "Edit"}</span>
                </th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-[var(--line)] border-y border-[var(--line)] lg:table-row-group">
              {rows.map((row) => {
                const cell =
                  "max-lg:flex max-lg:justify-between max-lg:gap-4 max-lg:py-0.5 max-lg:before:text-[var(--muted)] max-lg:before:content-[attr(data-label)] lg:py-3 lg:pr-4";
                return (
                  <tr
                    key={row.name + row.unit}
                    className="block py-4 lg:table-row"
                  >
                    <th
                      scope="row"
                      className="block font-semibold [overflow-wrap:anywhere] max-lg:mb-1 lg:table-cell lg:max-w-72 lg:py-3 lg:pr-4"
                    >
                      {row.name}
                      {row.products.length > 0 && (
                        <span className="block text-sm font-normal text-[var(--muted)]">
                          {row.products
                            .map(({ name }) => name[locale])
                            .join(", ")}
                        </span>
                      )}
                    </th>
                    <td className={cell} data-label={sk ? "Zostáva" : "Left"}>
                      <span className="tabular-nums max-lg:text-right">
                        <span
                          className={
                            row.remaining !== null && row.remaining < 0
                              ? "font-semibold text-[var(--danger)]"
                              : "font-semibold"
                          }
                        >
                          {row.remaining === null
                            ? "–"
                            : amount(row.remaining, row)}
                        </span>
                        {row.reserved > 0 && (
                          <span className="block text-sm text-[var(--muted)]">
                            {sk ? "objednávky minú " : "orders will use "}
                            {amount(row.reserved, row)}
                          </span>
                        )}
                      </span>
                    </td>
                    <td
                      className={cell}
                      data-label={sk ? "Vystačí ešte na" : "Lasts for"}
                    >
                      {row.days === null
                        ? "–"
                        : row.days
                          ? lasts(row.days)
                          : sk
                            ? "nestačí"
                            : "not enough"}
                    </td>
                    <td
                      className={cell + " tabular-nums"}
                      data-label={sk ? "Minie sa za týždeň" : "Used per week"}
                    >
                      {amount(row.weekly, row)}
                    </td>
                    <td
                      className={cell + " tabular-nums"}
                      data-label={sk ? "Nákupná cena" : "Purchase price"}
                    >
                      {row.unitCost === null
                        ? "–"
                        : `${price.format(row.unitCost)} / ${row.unit}`}
                    </td>
                    <td className={cell} data-label={sk ? "Stav" : "State"}>
                      {state(row)}
                    </td>
                    <td className="block pt-2 text-right lg:table-cell lg:py-3">
                      <EditSupply row={row} sk={sk} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="my-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <div className="grid gap-5">
              <Card
                tone={shopping.length ? "task" : undefined}
                title={sk ? "Nákupný zoznam" : "Shopping list"}
              >
                {shopping.length ? (
                  <>
                    <ul className="divide-y divide-[var(--task-line)]">
                      {shopping.map((row) => (
                        <li
                          key={row.name + row.unit}
                          className="py-2.5 [overflow-wrap:anywhere]"
                        >
                          <p className="font-semibold">
                            {packs(row)} {row.name}
                          </p>
                          <p className="text-sm text-[var(--muted)]">
                            {row.supplier && row.supplier + ", "}
                            {sk ? "dodanie " : "delivery "}
                            {sk
                              ? plural(row.leadDays, "deň", "dni", "dní")
                              : plural(row.leadDays, "day", "days")}
                          </p>
                        </li>
                      ))}
                    </ul>
                    <p className="text-sm text-[var(--muted)]">
                      {sk
                        ? "Množstvo vystačí na štyri týždne po dodaní."
                        : "The amounts last four weeks after delivery."}
                    </p>
                    <div className="flex flex-wrap justify-end gap-3">
                      <Ordered
                        items={shopping.map(({ name, unit, buy, ordered }) => ({
                          name,
                          unit,
                          quantity:
                            Math.round((buy + (ordered ?? 0)) * 10_000) /
                            10_000,
                        }))}
                        message={
                          sk ? "Označené ako objednané" : "Marked as ordered"
                        }
                        sk={sk}
                      >
                        {sk ? "Označiť ako objednané" : "Mark as ordered"}
                      </Ordered>
                      <CopyList text={list} sk={sk} />
                    </div>
                  </>
                ) : (
                  <p>
                    {sk
                      ? "Teraz netreba nič objednať."
                      : "Nothing has to be ordered now."}
                  </p>
                )}
              </Card>
              {coming.length > 0 && (
                <Card title={sk ? "Na ceste" : "On the way"}>
                  <ul className="divide-y divide-[var(--line)]">
                    {coming.map((row) => (
                      <li
                        key={row.name + row.unit}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                      >
                        <div className="min-w-0 [overflow-wrap:anywhere]">
                          <p className="font-semibold">
                            {amount(row.ordered!, row)} {row.name}
                          </p>
                          {row.orderedAt && (
                            <p className="text-sm text-[var(--muted)]">
                              {sk ? "Objednané " : "Ordered "}
                              {date.format(row.orderedAt)}
                              {sk ? ", má prísť " : ", due "}
                              {date.format(
                                row.orderedAt + row.leadDays * 86_400_000,
                              )}
                            </p>
                          )}
                        </div>
                        <Ordered
                          items={[
                            { name: row.name, unit: row.unit, quantity: 0 },
                          ]}
                          message={
                            sk ? "Objednanie je zrušené" : "No longer ordered"
                          }
                          sk={sk}
                        >
                          {sk ? "Nie je objednané" : "Not ordered"}
                        </Ordered>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
            <div className="grid gap-5">
              <Card
                tone="waste"
                title={(sk ? "Odpad, " : "Waste, ") + monthName(month)}
              >
                <p className="text-3xl font-bold tabular-nums">
                  {euros(waste.spoiled + waste.cancelled)}
                </p>
                <dl className="divide-y divide-[var(--waste-line)]">
                  {(
                    [
                      [spoiledPrints, waste.spoiled],
                      [
                        sk
                          ? "Zrušené po začatí tlače"
                          : "Cancelled after printing started",
                        waste.cancelled,
                      ],
                      [
                        (sk ? "Spolu za " : "Total for ") +
                          monthName(month.minus({ months: 1 })),
                        before.spoiled + before.cancelled,
                      ],
                    ] as const
                  ).map(([label, cents]) => (
                    <div
                      key={label}
                      className="flex justify-between gap-4 py-2.5"
                    >
                      <dt>{label}</dt>
                      <dd className="font-semibold tabular-nums">
                        {euros(cents)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>
              {history.length > 0 && (
                <details className="card">
                  <summary className="cursor-pointer font-semibold">
                    {sk ? "Posledné dodávky a inventúry" : "Recent changes"}
                  </summary>
                  <ol className="divide-y divide-[var(--line)]">
                    {history.map((move) => (
                      <li
                        key={move.id}
                        className="py-2.5 text-sm [overflow-wrap:anywhere]"
                      >
                        <p className="font-semibold">
                          {move.kind === "delivery" ? "+ " : "= "}
                          {amount(move.quantity, move)} {move.name}
                        </p>
                        <p className="text-[var(--muted)]">
                          {move.kind === "delivery"
                            ? sk
                              ? "Dodávka"
                              : "Delivery"
                            : sk
                              ? "Inventúra"
                              : "Count"}{" "}
                          {date.format(Date.parse(move.at))}
                          {move.by && " · " + move.by}
                        </p>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </div>
          </div>
        </>
      )}
    </Container>
  );
}
