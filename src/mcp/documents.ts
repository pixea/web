import { documentPanel } from "@/shop/invoices/panel";
import type { AcceptedOrder } from "@/shop/orders";
import { db } from "./oauth";

export async function orderDocuments(
  order: AcceptedOrder,
  origin: string,
  staff: boolean,
) {
  const { current, active, returns, targets, ready, sent, total, advance } =
    await documentPanel(db(), order, staff);
  const invoices = current.map(
    ({ id, number, kind, issueDate, grossCents, balanceCents, snapshot }) => {
      const url =
        origin +
        "/api/invoices/" +
        encodeURIComponent(order.id) +
        "/" +
        encodeURIComponent(id);
      return {
        id,
        number,
        kind,
        issueDate,
        grossCents,
        balanceCents,
        original: snapshot.original,
        url,
        print: staff && kind === "supply" ? url + "?print=1" : undefined,
      };
    },
  );
  return {
    invoices,
    ...(staff && {
      issuingEnabled: active,
      structuredDeliveryEnabled: ready,
      deliveries: sent,
      refunds: returns,
      correctionTargets: targets,
      total,
      advance,
    }),
  };
}
