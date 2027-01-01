import { can } from "@/lib/acl";
import { Card, PageHeading } from "@/components/workspace-ui";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
} from "@heroicons/react/24/outline";
import { Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { LiveRefresh } from "@/components/live-refresh";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import { groupAttention, stages, workingHours } from "@/shop/attention";
import { checks } from "@/shop/attention-checks";
import { attentionLabels, elapsed } from "@/shop/attention-labels";
import { copy, money } from "@/shop/copy";
import { overview } from "@/shop/overview";
import { inboxEnabled } from "@/shop/support-mail";
import { tickets } from "@/shop/tickets";
import WorkingHours from "../orders/hours";
import { TicketRow } from "../orders/messages/ticket-row";

const shown = 5;

function Section({
  title,
  href,
  all,
  empty,
  children,
}: {
  title: string;
  href: "/orders" | "/orders/attention" | "/orders/messages";
  all: string;
  /** Shown in place of the list when there is nothing in it. */
  empty?: string | false;
  children: ReactNode;
}) {
  return (
    <Card
      title={title}
      action={
        <Link href={href} prefetch={false} className="text-link gap-1 text-sm">
          {all}
          <ArrowRightIcon aria-hidden className="size-4" />
        </Link>
      }
    >
      {empty ? (
        <p className="flex items-center gap-2 py-3 text-[var(--muted)]">
          <CheckCircleIcon
            aria-hidden
            className="size-5 shrink-0 text-[var(--ok)]"
          />
          {empty}
        </p>
      ) : (
        children
      )}
    </Card>
  );
}

export default async function DashboardPage() {
  const locale = (await getLocale()) as Locales;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({ locale, href: "/dashboard" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const sk = locale === "sk";
  const db = getDb().$client;
  const [{ now, sources, calendar }, summary, open] = await Promise.all([
    checks(locale),
    overview(db),
    tickets(db, { open: true, page: 0, inbox: inboxEnabled() }),
  ]);
  const issues = groupAttention(sources, "", 0, now, calendar);
  const labels = attentionLabels(sk);
  const checked = Object.values(sources).some(Boolean);
  const { status } = copy[locale];
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  const row =
    "flex min-w-0 items-center justify-between gap-4 rounded-lg py-3 hover:text-[var(--link)]";
  return (
    <Container className="w-full" mt="5">
      <LiveRefresh />
      <PageHeading title={sk ? "Prehľad" : "Dashboard"}>
        <WorkingHours
          now={now}
          {...workingHours(now, calendar)}
          locale={locale}
        />
      </PageHeading>

      <ul className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stages.map((stage) => (
          <li key={stage}>
            <Link
              href={
                stage === "new"
                  ? "/orders/review"
                  : stage === "processed"
                    ? "/orders/production"
                    : stage === "prepared"
                      ? "/orders/dispatch"
                      : { pathname: "/orders", query: { stage } }
              }
              prefetch={false}
              className="panel flex h-full flex-col justify-between gap-2 !p-4 hover:bg-[var(--tint)] sm:!p-5"
            >
              <span className="text-[0.9375rem] font-medium text-[var(--muted)]">
                {status[stage]}
              </span>
              <strong className="text-3xl font-bold leading-none">
                {summary.stages[stage] ?? 0}
              </strong>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[0.9375rem] text-[var(--muted)]">
        {sk ? "Nové objednávky" : "New orders"} · {sk ? "dnes" : "today"}{" "}
        <strong className="font-semibold text-[var(--ink)]">
          {summary.today.count} ({money(summary.today.cents, locale)})
        </strong>{" "}
        · {sk ? "za 7 dní" : "last 7 days"}{" "}
        <strong className="font-semibold text-[var(--ink)]">
          {summary.week.count} ({money(summary.week.cents, locale)})
        </strong>
      </p>

      <div className="my-6 grid items-start gap-5 lg:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Section
            title={
              (sk ? "Problémy" : "Problems") +
              (issues.length ? ` · ${issues.length}` : "")
            }
            href="/orders/attention"
            all={sk ? "Zobraziť všetko" : "View all"}
            empty={
              !issues.length &&
              (checked
                ? sk
                  ? "Nič nečaká na vyriešenie."
                  : "Nothing needs your attention."
                : sk
                  ? "Kontroly teraz nie sú dostupné."
                  : "Checks are unavailable right now.")
            }
          >
            <ul className="divide-y divide-[var(--line)]">
              {issues.slice(0, shown).map(([item, ...more], i) => (
                <li key={item.orderId ?? i}>
                  <a
                    className={row}
                    href={
                      item.href ||
                      getPathname({ locale, href: "/orders/attention" })
                    }
                  >
                    <span className="min-w-0">
                      <strong className="block font-semibold">
                        {labels[item.reason][0]}
                        {more.length > 0 && ` +${more.length}`}
                      </strong>
                      <span className="block text-sm text-[var(--muted)] [overflow-wrap:anywhere]">
                        {item.orderId ? "#" : ""}
                        {item.reference}
                        {item.detail && " · " + item.detail}
                      </span>
                    </span>
                    <time
                      dateTime={item.since}
                      title={date.format(new Date(item.since))}
                      className="flex shrink-0 items-center gap-1 text-sm text-[var(--muted)]"
                    >
                      <ClockIcon aria-hidden className="size-4" />
                      {elapsed(now, item.since, calendar)}
                    </time>
                  </a>
                </li>
              ))}
            </ul>
          </Section>
          <Section
            title={sk ? "Správy bez odpovede" : "Messages to answer"}
            href="/orders/messages"
            all={sk ? "Všetky správy" : "All messages"}
            empty={
              !open.length &&
              (sk ? "Na všetko ste odpovedali." : "You’ve answered everything.")
            }
          >
            <ul className="divide-y divide-[var(--line)]">
              {open.slice(0, shown).map((ticket) => (
                <TicketRow
                  key={ticket.kind + ticket.id}
                  ticket={ticket}
                  locale={locale}
                />
              ))}
            </ul>
          </Section>
        </div>
        <Section
          title={sk ? "Najnovšie objednávky" : "Latest orders"}
          href="/orders"
          all={sk ? "Všetky objednávky" : "All orders"}
          empty={
            !summary.latest.length &&
            (sk ? "Zatiaľ žiadne objednávky." : "No orders yet.")
          }
        >
          <ul className="divide-y divide-[var(--line)]">
            {summary.latest.map((order) => (
              <li key={order.id}>
                <Link
                  className={row}
                  prefetch={false}
                  href={{ pathname: "/orders/[id]", params: { id: order.id } }}
                >
                  <span className="min-w-0">
                    <strong className="block font-semibold tabular-nums">
                      #{order.reference}
                    </strong>
                    <time
                      dateTime={order.created}
                      className="block text-sm text-[var(--muted)]"
                    >
                      {date.format(new Date(order.created))}
                    </time>
                  </span>
                  <span className="shrink-0 text-right">
                    <strong className="block font-semibold tabular-nums">
                      {money(order.total, locale)}
                    </strong>
                    <span className="block text-sm text-[var(--muted)]">
                      {order.cancelledAt
                        ? sk
                          ? "Zrušená"
                          : "Cancelled"
                        : status[order.status]}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </Container>
  );
}
