import type { ReactNode } from "react";
import { Action, Card, PageHeading, Stats } from "@/components/workspace-ui";
import { marginReport } from "@/shop/margin";
import { plural } from "@/utils/plural";
import { can } from "@/lib/acl";
import { DateTime } from "luxon";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { Container } from "@radix-ui/themes";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { money } from "@/shop/copy";
import {
  editions,
  monthly,
  saved,
  savedMonths,
  sentMonth,
  validPeriod,
  zone,
  type Report,
} from "@/shop/accounting/month";
import Download from "./download";
import Month from "./month";
import Sent from "./sent";

export default async function Accounting({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; version?: string }>;
}) {
  const user = (await auth())?.user;
  if (!user?.id || !can(user, "backOffice")) notFound();
  const query = await searchParams;
  const locale = (await getLocale()) === "sk" ? "sk" : "en";
  const sk = locale === "sk";
  const period =
    query.period ?? DateTime.now().setZone(zone).toFormat("yyyy-MM");
  if (
    typeof period !== "string" ||
    !validPeriod(period) ||
    (query.version !== undefined &&
      (!/^[a-f0-9]{64}$/.test(query.version) ||
        typeof query.version !== "string"))
  )
    notFound();
  const date = DateTime.fromISO(period + "-01", { zone });
  const fmt = (at: string) =>
    DateTime.fromISO(at, { zone })
      .setLocale(sk ? "sk-SK" : "en-GB")
      .toLocaleString(DateTime.DATETIME_SHORT);
  const url = (month: string, version?: string) => ({
    pathname: "/orders/accounting" as const,
    query: { period: month, version },
  });
  const db = getDb().$client;
  const current = await monthly(db, period);
  const report = query.version
    ? await saved(db, period, query.version)
    : current;
  if (!report) notFound();
  const { revision } = report;
  const { totals: t, entries, exceptions, balances } = report.report;
  const [previous, sent, months] = await Promise.all([
    editions(db, period),
    sentMonth(db, period),
    savedMonths(db),
  ]);
  const upToDate = sent?.revision === current.revision;
  const generated =
    previous.find((item) => item.revision === revision)?.generated ??
    report.generated;
  const pdf = entries.filter((item) => item.id).length;
  const amount = (n: number) => money(n, locale);
  const earlier = date.minus({ months: 1 }).toFormat("yyyy-MM"),
    later = date.plus({ months: 1 }).toFormat("yyyy-MM");
  const rows: [string, number][] = [
    [sk ? "Začiatočný zostatok" : "Opening balance", t.opening],
    [sk ? "Faktúry" : "Sales invoices", t.supply],
    [sk ? "Opravné faktúry" : "Credit notes", t.correction],
    [sk ? "Bankové prevody" : "Bank transfers", -t.transfer],
    [sk ? "Dobierky" : "Cash on delivery", -t.collection],
    [sk ? "Vrátené platby" : "Refunds", t.refund],
  ];
  const older = revision !== current.revision;
  const ended = period < DateTime.now().setZone(zone).toFormat("yyyy-MM");
  const sales = await marginReport(db, locale, {
    from: date.toISODate()!,
    to: date.endOf("month").toISODate()!,
  });
  const costless = sales ? sales.total.items - sales.total.recorded : 0;
  const invoiceCount = entries.filter(({ kind }) => kind === "supply").length;
  const month = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: zone,
  }).format(date.toJSDate());
  const steps: {
    name: string;
    fact: string;
    done: boolean;
    fix?: ReactNode;
  }[] = [
    {
      name: sk ? "Mesiac sa skončil" : "The month is over",
      fact: ended
        ? sk
          ? "údaje sú úplné"
          : "the figures are complete"
        : sk
          ? "údaje ešte pribúdajú"
          : "figures are still coming in",
      done: ended,
    },
    {
      name: sk ? "Prevody priradené" : "Transfers linked",
      fact: exceptions.length
        ? (sk ? "Prevody na kontrolu: " : "Transfers for review: ") +
          exceptions.length
        : sk
          ? "všetky"
          : "all of them",
      done: !exceptions.length,
      fix: (
        <Link href="/orders/payments">
          {sk ? "Priradiť prevody" : "Link transfers"}
        </Link>
      ),
    },
    {
      name: sk ? "Náklady doplnené" : "Costs filled in",
      fact: costless
        ? sk
          ? "chýba " + plural(costless, "položka", "položky", "položiek")
          : plural(costless, "item", "items") + " missing"
        : sk
          ? "všetky"
          : "all of them",
      done: !costless,
      fix: (
        <Link
          href={{
            pathname: "/margin",
            query: {
              from: date.toISODate()!,
              to: date.endOf("month").toISODate()!,
              missing: "1",
            },
          }}
        >
          {sk ? "Doplniť náklady" : "Fill in costs"}
        </Link>
      ),
    },
    {
      name: sk ? "Odoslané účtovníkovi" : "Sent to the accountant",
      fact: sent
        ? upToDate
          ? fmt(new Date(sent.sentAt).toISOString())
          : sk
            ? "odvtedy sa údaje zmenili"
            : "the figures have changed since"
        : sk
          ? "ešte nie"
          : "not yet",
      done: upToDate,
    },
  ];
  const next = steps.find(({ done, fix }) => !done && fix);
  const documents = entries.filter((item) => item.id);
  const some = balances.length > 0 || exceptions.length > 0;
  return (
    <Container className="my-5 w-full">
      <PageHeading title={sk ? "Účtovníctvo" : "Accounting"}>
        {some && <Download sk={sk} period={period} revision={revision} />}
      </PageHeading>
      <nav
        className="mt-4 flex max-w-sm items-center gap-2"
        aria-label={sk ? "Výber mesiaca" : "Select month"}
      >
        <Action asChild disabled={!validPeriod(earlier)}>
          {validPeriod(earlier) ? (
            <Link
              prefetch={false}
              aria-label={sk ? "Predošlý mesiac" : "Previous month"}
              href={url(earlier)}
            >
              <ChevronLeftIcon className="size-5" />
            </Link>
          ) : (
            <span>
              <ChevronLeftIcon className="size-5" />
            </span>
          )}
        </Action>
        <Month
          key={period}
          period={period}
          sk={sk}
          latest={DateTime.now().setZone(zone).toFormat("yyyy-MM")}
        />
        {validPeriod(later) ? (
          <Action asChild>
            <Link
              prefetch={false}
              aria-label={sk ? "Ďalší mesiac" : "Next month"}
              href={url(later)}
            >
              <ChevronRightIcon className="size-5" />
            </Link>
          </Action>
        ) : (
          <Action disabled aria-label={sk ? "Ďalší mesiac" : "Next month"}>
            <ChevronRightIcon className="size-5" />
          </Action>
        )}
      </nav>
      {older && (
        <p data-tone="note" className="card mt-4 !block">
          {sk ? "Uložená verzia. " : "Saved version. "}
          <Link className="text-link" href={url(period)}>
            {sk ? "Aktuálny prehľad" : "Latest figures"}
          </Link>
        </p>
      )}
      {some ? (
        <>
          {!older && (
            <Card
              className="mt-5"
              title={(sk ? "Uzávierka: " : "Closing ") + month}
            >
              <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {steps.map(({ name, fact, done }, i) => (
                  <li key={name} className="flex items-start gap-3">
                    <span
                      aria-hidden
                      className={`grid size-8 shrink-0 place-items-center rounded-full font-semibold ${done ? "bg-[var(--ok)] text-[var(--page)]" : "border border-[var(--edge)]"}`}
                    >
                      {done ? <CheckIcon className="size-5" /> : i + 1}
                    </span>
                    <span>
                      <strong className="block font-semibold">
                        {name}
                        <span className="sr-only">
                          {done
                            ? sk
                              ? ", hotovo"
                              : ", done"
                            : sk
                              ? ", chýba"
                              : ", to do"}
                        </span>
                      </strong>
                      <span className="text-[0.9375rem] text-[var(--muted)]">
                        {fact}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap justify-end gap-2">
                {next && <Action asChild>{next.fix}</Action>}
                {ended && (
                  <Sent
                    period={period}
                    revision={revision}
                    sent={upToDate}
                    sk={sk}
                  />
                )}
              </div>
            </Card>
          )}
          <Stats
            items={[
              {
                label: sk ? "Vyfakturované" : "Invoiced",
                value: amount(t.supply),
                hint: sk
                  ? plural(invoiceCount, "faktúra", "faktúry", "faktúr")
                  : plural(invoiceCount, "invoice", "invoices"),
              },
              {
                label: sk ? "Opravené a vrátené" : "Credited",
                value: amount(t.correction || 0),
                hint: t.refund
                  ? (sk ? "vrátené " : "refunded ") + amount(t.refund)
                  : undefined,
              },
              {
                label: sk ? "Prijaté platby" : "Payments received",
                value: amount(t.transfer + t.collection),
                hint: t.collection
                  ? (sk ? "z toho dobierky " : "cash on delivery ") +
                    amount(t.collection)
                  : undefined,
              },
              {
                label: sk ? "Zostáva na konci mesiaca" : "Left at month end",
                value: amount(t.closing),
                tone: t.closing > 0 ? "waste" : undefined,
                hint:
                  t.closing < 0
                    ? sk
                      ? "v prospech zákazníkov"
                      : "in the customers’ favour"
                    : t.closing > 0
                      ? sk
                        ? "majú zaplatiť zákazníci"
                        : "customers still owe"
                      : sk
                        ? "všetko je vyrovnané"
                        : "all settled",
              },
            ]}
          />
          <div className="my-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Card title={sk ? "Doklady" : "Documents"}>
              {documents.length ? (
                <>
                  <Documents list={documents.slice(0, 10)} sk={sk} />
                  {documents.length > 10 && (
                    <details>
                      <summary className="min-h-11 cursor-pointer py-2 font-medium text-[var(--link)]">
                        {(sk ? "Ďalšie doklady: " : "More documents: ") +
                          (documents.length - 10)}
                      </summary>
                      <Documents list={documents.slice(10)} sk={sk} />
                    </details>
                  )}
                </>
              ) : (
                <p>
                  {sk
                    ? "V tomto mesiaci nie je žiadny doklad."
                    : "No documents this month."}
                </p>
              )}
            </Card>
            <div className="grid gap-5">
              <Card title={sk ? "Ako sme k tomu prišli" : "How it adds up"}>
                <dl className="!gap-0 divide-y divide-gray-6 !py-2 tabular-nums">
                  {rows.map(([label, value]) => (
                    <div
                      key={label}
                      className="flex items-baseline justify-between gap-2 py-3"
                    >
                      <dt>{label}</dt>
                      <dd className="whitespace-nowrap font-medium">
                        {amount(value || 0)}
                      </dd>
                    </div>
                  ))}
                  <div className="flex items-baseline justify-between gap-2 py-4 text-xl font-bold tracking-tight">
                    <dt>{sk ? "Konečný zostatok" : "Closing balance"}</dt>
                    <dd className="whitespace-nowrap">{amount(t.closing)}</dd>
                  </div>
                </dl>
                {t.closing < 0 && (
                  <p className="mb-2 text-sm text-gray-11">
                    {sk
                      ? "Záporný zostatok je v prospech zákazníkov."
                      : "A negative balance is credit in the customers’ favour."}
                  </p>
                )}
                {t.advance > 0 && (
                  <p className="mb-4 text-sm text-gray-11">
                    {sk
                      ? "Preddavky zahrnuté v platbách"
                      : "Advances included in payments"}{" "}
                    · {amount(t.advance)}
                  </p>
                )}
              </Card>
              <Card
                tone="quiet"
                title={sk ? "Čo je v balíku" : "What’s in the package"}
              >
                <p>
                  {sk
                    ? `${pdf} PDF a 5 tabuliek CSV: súhrn, doklady, platby, zostatky a prevody na kontrolu.`
                    : `${pdf} PDFs and 5 CSV tables: summary, documents, payments, balances and transfers for review.`}
                </p>
                <p className="text-sm text-[var(--muted)]">
                  {sk ? "Prehľad k" : "As of"} {fmt(generated)}
                </p>
              </Card>
            </div>
          </div>
        </>
      ) : (
        <p className="mt-6 text-[var(--muted)]">
          {sk
            ? "V tomto mesiaci nie sú žiadne záznamy."
            : "No records for this month."}
        </p>
      )}
      {months.length > 0 && (
        <Card className="mt-5" title={sk ? "Uložené mesiace" : "Saved months"}>
          <ul>
            {months.map((item) => (
              <li
                key={item.period}
                className="flex min-h-12 flex-wrap items-center justify-between gap-x-5 border-t border-[var(--line)] py-2"
              >
                <Link
                  prefetch={false}
                  className="text-link font-semibold"
                  href={url(item.period)}
                >
                  {new Intl.DateTimeFormat(locale, {
                    month: "long",
                    year: "numeric",
                    timeZone: zone,
                  }).format(
                    DateTime.fromISO(item.period + "-01", { zone }).toJSDate(),
                  )}
                </Link>
                <span className="text-[0.9375rem] text-[var(--muted)]">
                  {item.sentAt
                    ? (sk ? "účtovník má od " : "sent ") +
                      fmt(new Date(item.sentAt).toISOString())
                    : sk
                      ? "účtovník ešte nemá"
                      : "not sent yet"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {previous.length > 0 && (
        <details className="mt-5">
          <summary className="cursor-pointer font-medium">
            {sk ? "Uložené verzie" : "Saved versions"} ({previous.length})
          </summary>
          {previous.map((item) => (
            <Link
              className="text-link my-3 block"
              href={url(period, item.revision)}
              key={item.revision}
            >
              {fmt(item.generated)} · {item.revision.slice(0, 8)}
            </Link>
          ))}
        </details>
      )}
    </Container>
  );
}

const kinds = {
  advance: ["Zálohová faktúra", "Advance invoice"],
  supply: ["Faktúra", "Invoice"],
  correction: ["Opravná faktúra", "Credit note"],
} as Record<string, [string, string]>;

function Documents({ list, sk }: { list: Report["entries"]; sk: boolean }) {
  const locale = sk ? "sk" : "en";
  return (
    <ul>
      {list.map((item) => (
        <li
          key={item.reference}
          className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-5 border-t border-[var(--line)] py-2"
        >
          <div className="min-w-0">
            <a
              className="text-link font-semibold"
              href={`/api/invoices/${encodeURIComponent(item.orderId!)}/${encodeURIComponent(item.id!)}`}
            >
              {item.reference}
            </a>
            <span className="block text-[0.9375rem] text-[var(--muted)]">
              {kinds[item.kind]?.[sk ? 0 : 1]}, {sk ? "objednávka " : "order "}
              <Link
                prefetch={false}
                className="text-link"
                href={{
                  pathname: "/orders/[id]",
                  params: { id: item.orderId! },
                }}
              >
                {item.order}
              </Link>
            </span>
          </div>
          <div className="text-right tabular-nums">
            <strong>{money(item.cents, locale)}</strong>
            <span className="block text-[0.9375rem] text-[var(--muted)]">
              {(sk ? "DPH " : "VAT ") + money(item.vat ?? 0, locale)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
