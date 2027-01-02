import { Action } from "@/components/workspace-ui";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { conversation, orderMail } from "@/shop/conversation";
import { sendsMail } from "@/shop/mail";
import { mailTitle } from "@/shop/mail-title";
import type { AcceptedOrder } from "@/shop/orders";
import { queuedMail } from "@/shop/outbox";
import { readPreferences } from "@/shop/settings/preferences";
import { markRead } from "@/shop/production";
import PendingMail from "./[id]/pending-mail";
import MessageForm from "./message-form";
import Timeline from "./timeline";

/** The whole exchange about one order: replies, notes and automatic emails. */
export default async function OrderMessages({
  order,
  locale,
  recent,
}: {
  order: AcceptedOrder;
  locale: Locales;
  recent?: number;
}) {
  const sk = locale === "sk";
  const sends = sendsMail();
  const [entries, mail, queued, { replies }] = await Promise.all([
    conversation(order.id),
    orderMail(order.id),
    queuedMail(getDb().$client, order.id),
    readPreferences(getDb().$client),
  ]);
  const waiting = new Set(queued.map(({ id }) => id));
  const latest = entries.findLast((entry) => entry.pending)?.id ?? null;
  const all = [
    ...entries.map((entry) => ({
      ...entry,
      waiting: waiting.has(entry.id),
      via: !entry.customer
        ? undefined
        : entry.id.startsWith("resend-")
          ? sk
            ? "E-mail"
            : "Email"
          : "Web",
    })),
    ...mail.map((entry) => ({
      id: entry.id,
      created: entry.created,
      customer: 0,
      title: mailTitle({ ...entry, staff: 0 }, locale),
      waiting: !entry.sent,
    })),
  ].sort((a, b) => (a.created ?? "").localeCompare(b.created ?? ""));
  // A held status email has its own place next to the status.
  const listed = queued.filter(({ state }) => state !== "held");
  return (
    <div className="grid gap-4">
      {all.length > 0 && (
        <Timeline entries={all} locale={locale} recent={recent} />
      )}
      {latest && (
        <form action={markRead.bind(null, order.id, latest)}>
          <Action type="submit">
            {sk ? "Označiť ako vybavené" : "Mark resolved"}
          </Action>
        </form>
      )}
      {!order.cancelledAt && (
        <MessageForm
          key={order.id}
          id={order.id}
          revision={order.revision}
          status={order.status}
          latest={latest}
          email={order.email}
          sends={sends}
          answers={replies}
          language={order.snapshot.locale}
          locale={locale}
        />
      )}
      {listed.length > 0 && (
        <PendingMail id={order.id} items={listed} locale={locale} />
      )}
    </div>
  );
}
