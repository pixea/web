import StaffHeading from "../heading";
import {
  ArrowRightIcon,
  ClockIcon,
  AdjustmentsHorizontalIcon,
} from "@heroicons/react/24/outline";
import { Button, Container, Heading } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { Link } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { groupAttention } from "@/shop/attention";
import { staff } from "../labels";
import { checks } from "./checks";

const pageSize = 40;
const periods = [0, 1, 6, 24, 72, 168];

function elapsed(now: number, since: string) {
  const minutes = Math.floor((now - Date.parse(since)) / 60000);
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return minutes + " min";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " h";
  return Math.floor(hours / 24) + " d " + (hours % 24) + " h";
}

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
  const { now, sources, configured } = await checks(locale);
  const review = sk ? "Otvoriť objednávku" : "Open order";
  const invoice = sk ? "Otvoriť faktúru" : "Open invoice";
  const labels = {
    bank: [
      sk ? "Nepriradená platba" : "Payment needs review",
      sk ? "Skontrolovať platbu" : "Review payment",
    ],
    invoice: [
      sk ? "Vystavenie faktúry zlyhalo" : "Invoice creation failed",
      invoice,
    ],
    verteco: [
      sk ? "Odoslanie do Verteco zlyhalo" : "Verteco delivery failed",
      invoice,
    ],
    customer: [sk ? "Čaká na zákazníka" : "Waiting for customer", review],
    review: [sk ? "Pripravené na kontrolu" : "Ready for staff review", review],
    stage: [sk ? "Bez zmeny stavu" : "Past waiting limit", review],
    staffMail: [
      sk ? "Neodoslané upozornenie pre predajňu" : "Staff alert unsent",
      review,
    ],
    customerMail: [
      sk ? "Neodoslaný e-mail zákazníkovi" : "Customer email unsent",
      review,
    ],
  };
  const names = {
    mail: sk ? "odosielanie e-mailov" : "email delivery",
    orders: sk ? "časové limity" : "waiting limits",
    bank: sk ? "platby Fio" : "Fio transfers",
    invoices: sk ? "faktúry a Verteco" : "invoices and Verteco",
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
    <Container size="3" mt="5" className="w-full">
      <StaffHeading
        back={{ href: "/orders", label: view.title }}
        title={sk ? "Na riešenie" : "Needs attention"}
      />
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
          {sk ? "Čaká aspoň" : "Waiting at least"}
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
                  : h < 24
                    ? h + " h"
                    : h / 24 + " d"}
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
              const links = [
                ...new Map(
                  items.map((item) => [item.href, labels[item.reason][1]]),
                ).entries(),
              ];
              return (
                <li
                  key={first.orderId ?? i}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-5 sm:grid-cols-[10rem_1fr_auto]"
                >
                  <Heading as="h2" size="3" className="break-all tabular-nums">
                    {first.orderId ? "#" : ""}
                    {first.reference}
                  </Heading>
                  <div className="order-last col-span-2 grid min-w-0 gap-4 sm:order-none sm:col-span-1">
                    {items.map((item, k) => (
                      <div key={k}>
                        <p className="font-medium">{labels[item.reason][0]}</p>
                        <p className="mt-0.5 break-words text-sm text-gray-11">
                          {item.reference !== first.reference &&
                            item.reference + " · "}
                          {item.detail && item.detail + " · "}
                          <ClockIcon className="mr-1 inline size-4 align-text-bottom" />
                          <time
                            dateTime={item.since}
                            title={format.format(new Date(item.since))}
                          >
                            {elapsed(now, item.since)}
                          </time>
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="grid gap-3 text-right">
                    {links.map(([href, label]) => (
                      <a
                        className="inline-flex items-center justify-end gap-1 text-sm font-medium text-blue-11 hover:underline"
                        key={href}
                        href={href}
                      >
                        {label} <ArrowRightIcon className="size-4" />
                      </a>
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
