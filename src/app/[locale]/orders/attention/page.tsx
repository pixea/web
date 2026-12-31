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
import {
  businessMinutes,
  groupAttention,
  receiptHours,
  type Stage,
} from "@/shop/attention";
import { staff } from "@/shop/staff-labels";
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

function elapsed(now: number, since: string) {
  const minutes = businessMinutes(Date.parse(since), now);
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return minutes + " min";
  return Math.floor(minutes / 60) + " h";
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
  const { now, sources, limits, configured } = await checks(locale);
  const review = sk ? "Otvoriť objednávku" : "Open order";
  const mail = sk ? "Skontrolovať e-maily" : "Check emails";
  const labels = {
    reply: [
      sk ? "Správa od zákazníka" : "Customer message",
      sk ? "Otvoriť správy" : "Open messages",
    ],
    inbound: [
      sk
        ? "Skontrolujte prijatý e-mail v Resend"
        : "Check incoming email in Resend",
      sk ? "Označiť ako vybavené" : "Mark resolved",
    ],
    bank: [
      sk ? "Nepriradená platba" : "Payment needs review",
      sk ? "Skontrolovať platbu" : "Review payment",
    ],
    invoice: [
      sk ? "Vystavenie faktúry zlyhalo" : "Invoice creation failed",
      sk ? "Otvoriť doklady" : "Open documents",
    ],
    verteco: [
      sk ? "Doručenie cez Verteco" : "Verteco delivery",
      sk ? "Overiť doručenie" : "Check delivery",
    ],
    taxReport: [
      sk ? "Hlásenie finančnej správe" : "Tax report",
      sk ? "Otvoriť hlásenie" : "Review report",
    ],
    customer: [
      sk ? "Čaká na zákazníka" : "Waiting for customer",
      sk ? "Zobraziť požiadavku" : "View request",
    ],
    review: [
      sk ? "Pripravené na kontrolu" : "Ready for staff review",
      sk ? "Porovnať úpravy" : "Compare edits",
    ],
    stage: [sk ? "Bez zmeny stavu" : "Past waiting limit", review],
    staffMail: [
      sk ? "Čakajúce upozornenie pre predajňu" : "Staff alert pending",
      mail,
    ],
    customerMail: [
      sk ? "Čakajúci e-mail zákazníkovi" : "Customer email pending",
      mail,
    ],
  };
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
      <StaffHeading
        back={{ href: "/orders", label: view.title }}
        title={sk ? "Na riešenie" : "Needs attention"}
      />
      <div className="mt-3 text-sm text-gray-11">
        <p>
          {sk
            ? "Pracovný čas · Po – Pi 8:00 – 16:00 okrem dní pracovného pokoja"
            : "Business hours · Mon–Fri 08:00–16:00 Bratislava time, excluding Slovak holidays"}
        </p>
        {(limits || sources.verteco) && (
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            {Object.entries(limits ?? {}).map(([stage, hours]) => (
              <span key={stage} className="flex items-center gap-1">
                {copy[locale].status[stage as Stage]}
                <strong className="font-semibold text-gray-12">
                  {hours} h
                </strong>
              </span>
            ))}
            {sources.verteco && (
              <span className="flex items-center gap-1">
                {sk ? "Potvrdenia Peppol a C5" : "Peppol and C5 receipts"}
                <strong className="font-semibold text-gray-12">
                  {receiptHours} h
                </strong>
              </span>
            )}
          </div>
        )}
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
