import { refunds } from "@/shop/refunds/ledger";
import { fioCredentials } from "@/shop/fio";
import { remaining } from "@/shop/invoices/allocation";
import { documents, enabled } from "@/shop/invoices/ledger";
import { configured } from "@/shop/verteco/client";
import { deliveries } from "@/shop/verteco/queue";
import type { AcceptedOrder } from "@/shop/orders";

export async function documentPanel(
  db: D1Database,
  order: AcceptedOrder,
  staff: boolean,
) {
  const { payment } = order.snapshot.checkout;
  const current = await documents(db, order.id);
  const active =
    staff && enabled(process.env) && order.snapshot.invoicePolicy === "PX-SK-1";

  const returns =
    active &&
    process.env.PIXEA_FIO_MODE === "match" &&
    fioCredentials(process.env) &&
    current.some((doc) => doc.kind === "correction")
      ? await refunds(db, order.id)
      : [];

  const issued = current.find((d) => d.kind === "supply");
  const deposit = current.find((d) => d.kind === "advance");
  const last = current.at(-1);
  const total =
    last?.snapshot.original?.revisedCents ?? issued?.grossCents ?? order.total;
  const targets =
    active && issued && total > 0
      ? (() => {
          try {
            return remaining(order.snapshot, issued, current);
          } catch {
            return [];
          }
        })()
      : undefined;
  const ready = active && configured(process.env);
  const sent =
    staff &&
    current.some((doc) => doc.snapshot.structuredDelivery === "verteco")
      ? await deliveries(db, order.id)
      : [];
  const advance = payment === "transfer" && order.paid && !deposit && !issued;
  return {
    current,
    active,
    returns,
    issued,
    deposit,
    total,
    targets,
    ready,
    sent,
    advance,
  };
}
