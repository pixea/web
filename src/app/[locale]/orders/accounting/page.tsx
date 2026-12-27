import { DateTime } from "luxon";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { Button, Container } from "@radix-ui/themes";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link } from "@/i18n/navigation";
import { money } from "@/shop/copy";
import { monthly, saved, validPeriod, zone } from "@/shop/accounting/month";
import StaffHeading from "../heading";
import Download from "./download";
import Month from "./month";

export default async function Accounting({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; version?: string }>;
}) {
  const user = (await auth())?.user;
  if (!user?.id || user.role !== "admin") notFound();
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
  const previous = (
    await db
      .prepare(
        "SELECT generated,revision FROM accountingReport WHERE period=? ORDER BY generated DESC",
      )
      .bind(period)
      .all<{ generated: string; revision: string }>()
  ).results;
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
  return (
    <Container size="2" className="my-5 w-full">
      <StaffHeading
        title={sk ? "Účtovníctvo" : "Accounting"}
        back={{ href: "/orders", label: sk ? "Objednávky" : "Orders" }}
      />
      <nav
        className="mt-6 flex items-center gap-2"
        aria-label={sk ? "Výber mesiaca" : "Select month"}
      >
        <Button
          size="3"
          variant="soft"
          asChild
          disabled={!validPeriod(earlier)}
        >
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
        </Button>
        <Month
          key={period}
          period={period}
          sk={sk}
          latest={DateTime.now().setZone(zone).toFormat("yyyy-MM")}
        />
        {validPeriod(later) ? (
          <Button size="3" variant="soft" asChild>
            <Link
              prefetch={false}
              aria-label={sk ? "Ďalší mesiac" : "Next month"}
              href={url(later)}
            >
              <ChevronRightIcon className="size-5" />
            </Link>
          </Button>
        ) : (
          <Button
            disabled
            size="3"
            variant="soft"
            aria-label={sk ? "Ďalší mesiac" : "Next month"}
          >
            <ChevronRightIcon className="size-5" />
          </Button>
        )}
      </nav>
      {older && (
        <p className="mt-4 rounded-3 bg-yellow-3 p-3">
          {sk ? "Uložená verzia. " : "Saved version. "}
          <Link className="text-link" href={url(period)}>
            {sk ? "Aktuálny prehľad" : "Latest figures"}
          </Link>
        </p>
      )}
      <dl className="mt-5 divide-y divide-gray-6 tabular-nums">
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
      {exceptions.length > 0 && (
        <Link
          href="/orders/attention"
          className="mb-4 block font-medium text-yellow-11 underline underline-offset-4"
        >
          {sk ? "Prevody na kontrolu" : "Transfers for review"} ·{" "}
          {exceptions.length}
        </Link>
      )}
      {balances.length || exceptions.length ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-4 bg-gray-3 p-4">
          <div>
            <p className="font-semibold">{pdf} PDF · 5 CSV</p>
            <p className="mt-1 text-sm text-gray-11">
              {sk ? "Prehľad k" : "As of"} {fmt(generated)}
            </p>
          </div>
          <Download sk={sk} period={period} revision={revision} />
        </div>
      ) : (
        <p className="text-gray-11">
          {sk
            ? "V tomto mesiaci nie sú žiadne záznamy."
            : "No records for this month."}
        </p>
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
