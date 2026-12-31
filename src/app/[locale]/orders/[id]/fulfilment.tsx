import { getLocale } from "next-intl/server";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { latestReply } from "@/shop/conversation";
import { sendsMail } from "@/shop/mail";
import type { AcceptedOrder } from "@/shop/orders";
import { queuedMail } from "@/shop/outbox";
import { nextStatuses, previousStatus, undoMs } from "@/shop/sequence";
import OrderMessages from "../order-messages";
import StatusSwitcher, { type Held } from "./status-switcher";

export default async function Fulfilment({
  order,
  pendingCorrection,
}: {
  order: AcceptedOrder;
  pendingCorrection: boolean;
}) {
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const [queued, latest] = await Promise.all([
    queuedMail(getDb().$client, order.id),
    latestReply(order.id),
  ]);
  const sends = sendsMail();
  // A site that never sends can always take the latest status back.
  const mail = queued.find(
    (item) =>
      previousStatus(item.id) &&
      item.revision === order.revision &&
      !item.tried &&
      (!sends ||
        Date.parse(item.created ?? "") + undoMs > new Date().getTime()),
  );
  const held: Held | undefined = mail && {
    id: mail.id,
    leaves: Date.parse(mail.created!) + undoMs,
    previous: previousStatus(mail.id)!,
  };
  return (
    <>
      {!order.cancelledAt && (
        <section
          id="status"
          className="scroll-mt-24 border-t border-gray-6 pt-5"
        >
          <StatusSwitcher
            id={order.id}
            revision={order.revision}
            current={order.status}
            options={nextStatuses(order.status, pendingCorrection)}
            latest={latest}
            email={order.email}
            held={held}
            sends={sends}
            blocked={
              pendingCorrection
                ? sk
                  ? "Objednávku môžete označiť ako doručenú až po odoslaní opravy zákazníkom."
                  : "Wait for the customer to submit the correction before marking this order delivered."
                : undefined
            }
            locale={locale}
          />
        </section>
      )}
      <section
        id="conversation"
        className="scroll-mt-24 space-y-4 border-t border-gray-6 pt-5"
      >
        <h2 className="text-lg font-semibold">
          {sk ? "Správy so zákazníkom" : "Customer messages"}
        </h2>
        <OrderMessages order={order} locale={locale} recent={6} />
      </section>
    </>
  );
}
