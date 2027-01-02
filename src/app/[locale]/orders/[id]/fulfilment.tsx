import { getLocale } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { latestReply } from "@/shop/conversation";
import { heldChange } from "@/shop/held-change";
import { sendsMail } from "@/shop/mail";
import type { AcceptedOrder } from "@/shop/orders";
import { nextStatuses } from "@/shop/sequence";
import StatusSwitcher from "./status-switcher";

export default async function Fulfilment({
  order,
  pendingCorrection,
}: {
  order: AcceptedOrder;
  pendingCorrection: boolean;
}) {
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const [held, latest] = await Promise.all([
    heldChange(order),
    latestReply(order.id),
  ]);
  if (order.cancelledAt) return null;
  return (
    <section id="status" className="card scroll-mt-24">
      <StatusSwitcher
        id={order.id}
        revision={order.revision}
        current={order.status}
        options={nextStatuses(order.status, pendingCorrection)}
        latest={latest}
        email={order.email}
        held={held}
        sends={sendsMail()}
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
  );
}
