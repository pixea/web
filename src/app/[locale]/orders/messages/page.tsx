import { ArrowLeftIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import { Badge, Button, Container } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import { auth } from "@/auth";
import { LiveRefresh } from "@/components/live-refresh";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import { copy } from "@/shop/copy";
import { messageHistory } from "@/shop/message-history";
import { lookup } from "@/shop/order-lookup";
import { findOrder } from "@/shop/orders";
import { queuedMail, type Queued } from "@/shop/outbox";
import { inboxEnabled } from "@/shop/support-mail";
import { openTickets, ticketPage, tickets } from "@/shop/tickets";
import PendingMail from "../[id]/pending-mail";
import StaffHeading from "../heading";
import OrderMessages from "../order-messages";
import { DirectMail, Thread, Unmatched } from "./inbox";
import Mailbox from "./mailbox";
import { TicketRow } from "./ticket-row";

const path = "/orders/messages";
type Query = Partial<
  Record<
    | "order"
    | "ticket"
    | "thread"
    | "mail"
    | "check"
    | "view"
    | "sent"
    | "page"
    | "write",
    string
  >
>;

async function OrderTicket({ id, locale }: { id: string; locale: Locales }) {
  const sk = locale === "sk";
  const order = await findOrder(id);
  if (!order) notFound();
  return (
    <section className="mt-5 max-w-3xl space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-semibold">
            {(sk ? "Objednávka #" : "Order #") + order.reference}
          </h2>
          <Badge
            size="2"
            color={order.cancelledAt ? "red" : undefined}
            highContrast
          >
            {order.cancelledAt
              ? sk
                ? "Zrušená"
                : "Cancelled"
              : copy[locale].status[order.status]}
          </Badge>
          <Link
            prefetch={false}
            href={{ pathname: "/orders/[id]", params: { id } }}
            className="text-link"
          >
            {sk ? "Otvoriť objednávku" : "Open order"}
          </Link>
        </div>
        <p className="text-[var(--muted)] [overflow-wrap:anywhere]">
          {order.email}
        </p>
      </div>
      <OrderMessages order={order} locale={locale} />
    </section>
  );
}

export default async function Messages({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const locale = (await getLocale()) as Locales;
  if ((await auth())?.user.role !== "admin") {
    const target = getPathname({ locale, href: path });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: target }));
  }
  const sk = locale === "sk";
  const query = Object.fromEntries(
    Object.entries(await searchParams).filter(
      ([, value]) => typeof value === "string",
    ),
  ) as Query;
  const { ticket, thread, mail, check } = query;
  const reference =
    query.order && /^\d{1,10}$/.test(query.order) ? "#" + query.order : "";
  const page =
    query.page && /^\d{1,5}$/.test(query.page) ? Number(query.page) : 0;
  const db = getDb().$client;
  const inbox = inboxEnabled();
  const detail = ticket || thread || mail || check;
  const view =
    reference || query.sent === "1" || query.write === "1"
      ? "sent"
      : query.view === "queue" || query.view === "all"
        ? query.view
        : "open";
  const [open, queued] = await Promise.all([
    openTickets(db, inbox),
    queuedMail(db),
  ]);

  const tabs: [typeof view, string, Query, number?][] = [
    ["open", sk ? "Na odpoveď" : "To answer", {}, open],
    ["all", sk ? "Všetky" : "All", { view: "all" }],
    [
      "queue",
      sk ? "Na odoslanie" : "To send",
      { view: "queue" },
      queued.length,
    ],
    ["sent", sk ? "Odoslané" : "Sent", { sent: "1" }],
  ];
  const frame = (children: ReactNode) => (
    <Container className="w-full" mt="5">
      <StaffHeading title={sk ? "Správy" : "Messages"}>
        {!detail && view !== "sent" && (
          <Button size="3" asChild>
            <Link
              prefetch={false}
              href={{ pathname: path, query: { write: "1" } }}
            >
              <PencilSquareIcon className="size-5" />
              {sk ? "Nová správa" : "New message"}
            </Link>
          </Button>
        )}
      </StaffHeading>
      {detail ? (
        <Link prefetch={false} href={path} className="text-link mt-2 gap-1.5">
          <ArrowLeftIcon aria-hidden className="size-4" />
          {sk ? "Všetky správy" : "All messages"}
        </Link>
      ) : (
        <nav
          aria-label={sk ? "Správy" : "Messages"}
          className="mt-4 flex overflow-x-auto sm:gap-2 border-b border-[var(--line)]"
        >
          {tabs.map(([key, label, target, count]) => (
            <Link
              key={key}
              prefetch={false}
              href={{ pathname: path, query: target }}
              aria-current={key === view ? "page" : undefined}
              className="flex min-h-12 shrink-0 items-center whitespace-nowrap border-b-2 border-transparent px-2 font-medium text-[var(--muted)] -outline-offset-2 hover:text-[var(--ink)] aria-[current=page]:border-[var(--link)] aria-[current=page]:text-[var(--link)]"
            >
              {label}
              {count ? " · " + count : ""}
            </Link>
          ))}
        </nav>
      )}
      {children}
    </Container>
  );

  if (ticket) return frame(<OrderTicket id={ticket} locale={locale} />);
  if (thread) return frame(<Thread locale={locale} id={thread} />);
  if (mail) return frame(<DirectMail locale={locale} id={mail} />);
  if (check) return frame(<Unmatched locale={locale} id={check} />);

  if (view === "queue") {
    const groups = Object.entries(
      Object.groupBy(queued, (item) => item.orderId ?? item.id),
    ) as [string, Queued[]][];
    return frame(
      <>
        <LiveRefresh />
        {groups.length ? (
          <ul className="divide-y divide-[var(--line)]">
            {groups.map(([id, items]) => (
              <li key={id} className="grid gap-2 py-5">
                {items[0].orderId && (
                  <Link
                    prefetch={false}
                    href={{ pathname: "/orders/[id]", params: { id } }}
                    className="w-fit text-lg font-semibold text-[var(--link)] hover:underline"
                  >
                    #{items[0].reference}
                  </Link>
                )}
                <PendingMail id={id} items={items} locale={locale} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-8 text-[var(--muted)]">
            {sk
              ? "Všetky e-maily odišli, nič nečaká."
              : "Every email has left. Nothing is waiting."}
          </p>
        )}
      </>,
    );
  }

  if (view !== "sent") {
    const rows = await tickets(db, { open: view === "open", page, inbox });
    const more = (n: number): ComponentProps<typeof Link>["href"] => ({
      pathname: path,
      query: { ...(view === "all" && { view }), page: n },
    });
    return frame(
      <>
        <LiveRefresh />
        {rows.length ? (
          <ol className="divide-y divide-[var(--line)]">
            {rows.slice(0, ticketPage).map((row) => (
              <TicketRow key={row.kind + row.id} ticket={row} locale={locale} />
            ))}
          </ol>
        ) : (
          <p className="py-8 text-[var(--muted)]">
            {view === "open"
              ? sk
                ? "Na všetko ste odpovedali."
                : "You’ve answered everything."
              : sk
                ? "Zatiaľ ste si s nikým nepísali."
                : "No conversations yet."}
          </p>
        )}
        <div className="flex justify-between">
          {page > 0 && (
            <Link className="text-link" prefetch={false} href={more(page - 1)}>
              {sk ? "Predchádzajúce" : "Previous"}
            </Link>
          )}
          {rows.length > ticketPage && (
            <Link
              className="text-link ml-auto"
              prefetch={false}
              href={more(page + 1)}
            >
              {sk ? "Ďalšie" : "Next"}
            </Link>
          )}
        </div>
      </>,
    );
  }

  const [matches, items] = await Promise.all([
    lookup(db, reference),
    messageHistory(db, reference),
  ]);
  const direct = queued.filter((item) => !item.orderId);
  return frame(
    <Mailbox
      write={query.write === "1"}
      locale={locale}
      query={reference}
      items={items}
      matches={matches}
      preview={process.env.PIXEA_ENVIRONMENT === "preview"}
    >
      {direct.map((item) => (
        <section
          key={item.id}
          className="mt-4 border-b border-[var(--line)] pb-4"
        >
          <PendingMail id={item.id} items={[item]} locale={locale} />
        </section>
      ))}
    </Mailbox>,
  );
}
