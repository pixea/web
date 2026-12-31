import StaffHeading from "../heading";
import {
  ArrowRightIcon,
  ClockIcon,
  AdjustmentsHorizontalIcon,
} from "@heroicons/react/24/outline";
import { Button, Container, Heading } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import getDb from "@/db";
import { auth } from "@/auth";
import { Link } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { copy } from "@/shop/copy";
import { groupAttention, receiptHours, type Stage } from "@/shop/attention";
import { staff } from "@/shop/staff-labels";
import { attentionLabels, elapsed } from "@/shop/attention-labels";
import { LiveRefresh } from "@/components/live-refresh";
import WorkingHours from "../hours";
import { checks } from "@/shop/attention-checks";

const pageSize = 40;
async function resolveInbound(reference: string) {
  "use server";
  if ((await auth())?.user.role !== "admin") return;
  await getDb()
    .$client.prepare(
      "UPDATE orderReply SET reviewed=? WHERE id=? AND body IS NULL AND reviewed IS NULL",
    )
    .bind(new Date().toISOString(), "resend-" + reference)
    .run();
  revalidatePath("/[locale]/orders/attention", "page");
}
const periods = [0, 1, 6, 8, 24, 40];

export default async function AttentionPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; hours?: string; page?: string }>;
}) {
  if ((await auth())?.user.role !== "admin") notFound();
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const view = staff[locale];
  const query = await searchParams;
  const { now, sources, limits, configured } = await checks(locale);
  const labels = attentionLabels(sk);
  const names = {
    replies: sk ? "správy zákazníkov" : "customer messages",
    mail: sk ? "odosielanie e-mailov" : "email delivery",
    orders: sk ? "časové limity" : "waiting limits",
    bank: sk ? "platby Fio" : "Fio transfers",
    invoices: sk ? "faktúry" : "invoices",
    verteco: "Verteco",
    corrections: sk ? "opravy" : "corrections",
  };
  const unavailable = Object.entries(names)
    .filter(
      ([key]) =>
        sources[key as keyof typeof sources] === undefined &&
        (key !== "orders" || configured),
    )
    .map(([, name]) => name);
  const present = new Set(
    Object.values(sources).flatMap(
      (source) => source?.map((item) => item.reason) ?? [],
    ),
  );
  const reason =
    query.reason && Object.hasOwn(labels, query.reason) ? query.reason : "";
  const hours = periods.find((item) => item === Number(query.hours)) ?? 0;
  const groups = groupAttention(sources, reason, hours, now);
  const pages = Math.max(1, Math.ceil(groups.length / pageSize));
  const page = Math.min(
    pages,
    Math.max(1, Math.trunc(Number(query.page)) || 1),
  );
  const path = (n: number) => ({
    pathname: "/orders/attention" as const,
    query: { reason, hours, page: n },
  });
  const format = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  return (
    <Container mt="5" className="w-full">
      <StaffHeading title={sk ? "Na riešenie" : "Needs attention"} />
      <div className="mt-2">
        <WorkingHours now={now} locale={locale} />
      </div>
      <form
        method="get"
        className="my-6 flex flex-wrap items-end gap-3 text-sm"
      >
        <label className="grid min-w-0 grow gap-1.5 font-medium">
          {sk ? "Dôvod" : "Reason"}
          <select
            name="reason"
            className="h-10 min-w-0 rounded-3 bg-panel-solid border border-gray-7 px-2 text-base font-normal"
            defaultValue={reason}
          >
            <option value="">{sk ? "Všetky dôvody" : "All reasons"}</option>
            {Object.entries(labels).map(([key, [label]]) => (
              <option
                key={key}
                value={key}
                disabled={!present.has(key as keyof typeof labels)}
              >
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 grow gap-1.5 font-medium">
          {sk ? "Pracovné hodiny" : "Business hours"}
          <select
            name="hours"
            defaultValue={hours}
            className="h-10 min-w-0 rounded-3 bg-panel-solid border border-gray-7 px-2 text-base font-normal"
          >
            {periods.map((h) => (
              <option key={h} value={h}>
                {h === 0
                  ? sk
                    ? "Bez obmedzenia"
                    : "Any time"
                  : (sk ? "Aspoň " : "At least ") + h + " h"}
              </option>
            ))}
          </select>
        </label>
        <Button size="3" type="submit">
          <AdjustmentsHorizontalIcon className="size-5" />{" "}
          {sk ? "Filtrovať" : "Apply"}
        </Button>
        {!!(hours || reason) && (
          <Link
            className="text-blue-11 py-2 hover:underline"
            href="/orders/attention"
          >
            {sk ? "Zrušiť filter" : "Clear"}
          </Link>
        )}
      </form>
      {groups.length ? (
        <ul className="border-y border-gray-6 divide-y divide-gray-6">
          {groups
            .slice((page - 1) * pageSize, page * pageSize)
            .map((items, i) => {
              const first = items[0];
              return (
                <li
                  key={first.orderId ?? i}
                  className="grid items-start gap-x-3 gap-y-2 py-5 sm:grid-cols-[10rem_minmax(0,1fr)]"
                >
                  <Heading as="h2" size="3" className="break-all tabular-nums">
                    {first.orderId ? "#" : ""}
                    {first.reference}
                  </Heading>
                  <div className="grid min-w-0 gap-4">
                    {items.map((item, k) => (
                      <div
                        key={k}
                        className="flex flex-col items-start gap-x-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="font-medium">
                            {labels[item.reason][0]}
                          </p>
                          <p className="mt-0.5 break-words text-sm text-gray-11">
                            {item.reference !== first.reference &&
                              item.reference + " · "}
                            {item.detail && item.detail + " "}
                            <time
                              className="inline-flex items-center gap-1 whitespace-nowrap align-bottom"
                              dateTime={item.since}
                              title={format.format(new Date(item.since))}
                            >
                              <ClockIcon className="size-4" aria-hidden />
                              {elapsed(now, item.since)}
                            </time>
                          </p>
                        </div>
                        {item.reason === "inbound" ? (
                          <form
                            action={resolveInbound.bind(null, item.reference)}
                          >
                            <button
                              type="submit"
                              className="min-h-10 text-sm font-medium text-blue-11 hover:underline"
                            >
                              {labels.inbound[1]}
                            </button>
                          </form>
                        ) : (
                          <a
                            className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-medium text-blue-11 hover:underline"
                            href={item.href}
                          >
                            {labels[item.reason][1]}
                            <span className="sr-only"> · {item.reference}</span>
                            <ArrowRightIcon className="size-4" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </li>
              );
            })}
        </ul>
      ) : (
        <p className="border-y border-gray-6 py-6">
          {!Object.values(sources).some(Boolean)
            ? sk
              ? "Kontroly nie sú dostupné."
              : "Checks are unavailable."
            : reason || hours
              ? sk
                ? "Filtru nezodpovedá žiadna položka."
                : "No items match these filters."
              : sk
                ? "Aktívne kontroly nenašli žiadny problém."
                : "No issues found by active checks."}
        </p>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex justify-between text-blue-11">
          {page > 1 && <Link href={path(page - 1)}>{view.previous}</Link>}
          {page < pages && (
            <Link className="ml-auto" prefetch={false} href={path(page + 1)}>
              {view.next}
            </Link>
          )}
        </nav>
      )}
      {(limits || sources.verteco) && (
        <details className="mt-6 text-sm text-gray-11">
          <summary className="w-fit cursor-pointer py-2 font-medium text-blue-11 hover:underline">
            {sk
              ? "Kedy sa tu objednávka objaví"
              : "When an order shows up here"}
          </summary>
          <p className="mb-2 max-w-prose">
            {sk
              ? "Keď ostane bez zmeny dlhšie, ako je uvedené. Počítame len pracovné hodiny, teda pondelok až piatok od 8:00 do 16:00 okrem sviatkov."
              : "When nothing changes for longer than listed. Only working hours count, Monday to Friday 8:00 to 16:00 except Slovak holidays."}
          </p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {Object.entries(limits ?? {}).map(([stage, hours]) => (
              <li key={stage}>
                {copy[locale].status[stage as Stage]}{" "}
                <strong className="font-semibold text-gray-12">
                  {hours} h
                </strong>
              </li>
            ))}
            {sources.verteco && (
              <li>
                {sk ? "Potvrdenia Peppol a C5" : "Peppol and C5 receipts"}{" "}
                <strong className="font-semibold text-gray-12">
                  {receiptHours} h
                </strong>
              </li>
            )}
          </ul>
        </details>
      )}
      <LiveRefresh />
      <div role="status" className="mt-5 space-y-1 text-sm text-gray-11">
        {!configured && (
          <p>
            {sk ? "Časové limity nie sú nastavené." : "Waiting limits are off."}
          </p>
        )}
        {!!unavailable.length && (
          <p>
            {sk ? "Nedostupné kontroly" : "Unavailable checks"} ·{" "}
            {unavailable.join(", ")}
          </p>
        )}
      </div>
    </Container>
  );
}
