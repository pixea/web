import { nextStatuses } from "@/shop/sequence";
import { update, markRead } from "@/shop/production";
import { FieldLabel } from "@/components/field-label";
import { PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { getLocale } from "next-intl/server";
import { Button, TextArea } from "@radix-ui/themes";
import getDb from "@/db";
import { pendingMail } from "@/shop/outbox";
import PendingMail from "./pending-mail";
import { type AcceptedOrder } from "@/shop/orders";
import { copy } from "@/shop/copy";
import { conversation } from "@/shop/conversation";
import { OrderConversation } from "@/components/order-conversation";
import type { Locales } from "@/i18n/locales";

export default async function Fulfilment({
  order,
  pendingCorrection,
}: {
  order: AcceptedOrder;
  pendingCorrection: boolean;
}) {
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const { status } = copy[locale];
  const [pending, entries] = await Promise.all([
    pendingMail(getDb().$client, order.id),
    conversation(order.id),
  ]);
  const latest = entries.findLast((entry) => entry.pending)?.id;
  const complete = order.status === "delivered";
  if (!pending.length && !entries.length && order.cancelledAt) return null;
  return (
    <section
      id="conversation"
      className="scroll-mt-24 space-y-4 border-t border-gray-6 pt-5"
    >
      <OrderConversation entries={entries} locale={locale} staff />
      {latest && (
        <form action={markRead.bind(null, order.id, latest)}>
          <Button type="submit" variant="soft">
            {sk ? "Označiť ako vybavené" : "Mark resolved"}
          </Button>
        </form>
      )}
      {!order.cancelledAt && (
        <form
          className="grid gap-3"
          action={update.bind(null, order.id, order.revision, latest ?? null)}
        >
          {complete ? (
            <input type="hidden" name="status" value="delivered" />
          ) : (
            <label className="grid gap-2 text-lg font-semibold">
              <FieldLabel required>
                {sk ? "Stav objednávky" : "Order status"}
              </FieldLabel>
              <select
                className="min-w-0 rounded-3 border border-gray-7 px-3 py-2 text-base font-normal bg-panel-solid"
                name="status"
                defaultValue={order.status}
              >
                {nextStatuses(order.status, pendingCorrection).map((s) => (
                  <option key={s} value={s}>
                    {status[s]}
                  </option>
                ))}
              </select>
              {pendingCorrection && (
                <span className="text-sm font-normal text-gray-11">
                  {sk
                    ? "Objednávku môžete označiť ako doručenú až po odoslaní opravy zákazníkom."
                    : "Wait for the customer to submit the correction before marking this order delivered."}
                </span>
              )}
            </label>
          )}
          <label className="grid gap-2 text-sm font-medium">
            <FieldLabel required={complete}>
              {complete
                ? sk
                  ? "Odpoveď zákazníkovi"
                  : "Reply to customer"
                : sk
                  ? "Správa pre zákazníka"
                  : "Message to customer"}
            </FieldLabel>
            <TextArea
              size="3"
              rows={3}
              name="note"
              maxLength={2000}
              required={complete}
            />
          </label>
          <p className="break-words text-sm text-gray-11">
            {complete
              ? sk
                ? "Odpoveď pošleme na"
                : "Reply will be emailed to"
              : sk
                ? "Zmenu stavu aj správu pošleme na"
                : "Status changes and messages will be emailed to"}{" "}
            {order.email}.
          </p>
          <Button size="3" type="submit">
            <PaperAirplaneIcon className="size-4" />
            {complete
              ? sk
                ? "Odoslať odpoveď"
                : "Send reply"
              : sk
                ? "Uložiť a poslať e-mail"
                : "Save and email customer"}
          </Button>
        </form>
      )}
      {pending.length > 0 && (
        <PendingMail id={order.id} pending={pending} sk={sk} />
      )}
    </section>
  );
}
