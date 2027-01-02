import { can } from "@/lib/acl";
import { Action, Card, PageHeading } from "@/components/workspace-ui";
import { DateTime } from "luxon";
import { ArrowRightIcon, ClockIcon } from "@heroicons/react/24/outline";
import { Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { Link } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { copy } from "@/shop/copy";
import {
  attentionKey,
  groupAttention,
  nextOpening,
  receiptHours,
  type Stage,
  workingHours,
} from "@/shop/attention";
import { staff } from "@/shop/staff-labels";
import { attentionLabels, elapsed } from "@/shop/attention-labels";
import { LiveRefresh } from "@/components/live-refresh";
import WorkingHours from "../hours";
import Postpone from "./postpone";
import { checks } from "@/shop/attention-checks";

import { resolveInbound as resolve } from "@/shop/messages";

const zone = "Europe/Bratislava";

const pageSize = 40;
async function resolveInbound(reference: string) {
  "use server";
  await resolve(reference);
}
const periods = [0, 1, 6, 8, 24, 40];

export default async function AttentionPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; hours?: string; page?: string }>;
}) {
  if (!can((await auth())?.user, "backOffice")) notFound();
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const view = staff[locale];
  const query = await searchParams;
  const { now, sources, postponed, limits, calendar } = await checks(locale);
  const clock = (minutes: number) =>
    Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");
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
        (key !== "orders" || limits),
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
  const opening = DateTime.fromMillis(nextOpening(now, calendar), { zone });
  const day = opening.hasSame(
    DateTime.fromMillis(now, { zone }).plus({ days: 1 }),
    "day",
  )
    ? 0
    : opening.weekday;
  const groups = groupAttention(sources, reason, hours, now, calendar);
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
      <PageHeading title={sk ? "Problémy" : "Problems"} />
      <div className="mt-2">
        <WorkingHours
          now={now}
          {...workingHours(now, calendar)}
          locale={locale}
        />
      </div>
      <form
        method="get"
        className="my-6 flex flex-wrap items-end gap-3 text-sm"
      >
        <label className="grid min-w-0 grow gap-1.5 font-medium">
          {sk ? "Dôvod" : "Reason"}
          <select
            name="reason"
            className="input font-normal"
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
            className="input font-normal"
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
        <Action type="submit">{sk ? "Filtrovať" : "Apply"}</Action>
        {!!(hours || reason) && (
          <Link className="text-link" href="/orders/attention">
            {sk ? "Zrušiť filter" : "Clear"}
          </Link>
        )}
      </form>
      {groups.length ? (
        <ul className="grid gap-3">
          {groups
            .slice((page - 1) * pageSize, page * pageSize)
            .map((items, i) => {
              const first = items[0];
              return (
                <li
                  key={first.orderId ?? i}
                  className="card items-start !gap-x-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
                >
                  <h2 className="break-all !text-base tabular-nums">
                    {first.orderId ? "#" : ""}
                    {first.reference}
                  </h2>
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
                              {elapsed(now, item.since, calendar)}
                            </time>
                          </p>
                        </div>
                        {item.reason === "inbound" ? (
                          <form
                            action={resolveInbound.bind(null, item.reference)}
                          >
                            <Action type="submit">{labels.inbound[1]}</Action>
                          </form>
                        ) : (
                          <a
                            className="text-link shrink-0 gap-1"
                            href={item.href}
                          >
                            {labels[item.reason][1]}
                            <span className="sr-only"> · {item.reference}</span>
                            <ArrowRightIcon className="size-4" />
                          </a>
                        )}
                      </div>
                    ))}
                    <Postpone
                      keys={items.map(attentionKey)}
                      name={first.reference}
                      day={day}
                      sk={sk}
                    />
                  </div>
                </li>
              );
            })}
        </ul>
      ) : (
        <p className="card">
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
      {postponed.length > 0 && (
        <Card className="mt-5" tone="quiet" title={sk ? "Odložené" : "Put off"}>
          <ul>
            {postponed.map((item) => (
              <li
                key={attentionKey(item)}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-3"
              >
                <div className="min-w-0 flex-1 basis-52">
                  <strong className="font-semibold">
                    {item.reference} · {labels[item.reason][0]}
                  </strong>
                  <span className="block text-[0.9375rem] text-[var(--muted)]">
                    {(sk ? "Vráti sa " : "Back on ") +
                      format.format(new Date(item.until))}
                  </span>
                </div>
                <Postpone
                  keys={[attentionKey(item)]}
                  name={item.reference}
                  sk={sk}
                />
              </li>
            ))}
          </ul>
        </Card>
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
              ? `Keď ostane bez zmeny dlhšie, ako je uvedené. Počítame len otváracie hodiny, teda pondelok až piatok od ${clock(calendar.opens)} do ${clock(calendar.closes)} okrem sviatkov a voľna.`
              : `When nothing changes for longer than listed. Only opening hours count, Monday to Friday ${clock(calendar.opens)} to ${clock(calendar.closes)} except Slovak holidays and days off.`}{" "}
            <Link
              prefetch={false}
              href={{ pathname: "/settings", query: { section: "limits" } }}
              className="text-link"
            >
              {sk ? "Zmeniť limity" : "Change the limits"}
            </Link>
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
        {!limits && (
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
