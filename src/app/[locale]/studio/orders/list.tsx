"use client";

import { useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action, Status } from "@/components/workspace-ui";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { copy, money } from "@/shop/copy";
import { repeatOrder } from "@/studios/order-actions";
import type { StudioOrder } from "@/studios/orders";

function Repeat({ id, sk }: { id: string; sk: boolean }) {
  const { show } = useToast();
  const [pending, start] = useTransition();
  return (
    <Action
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          if ((await repeatOrder(id).catch(() => false)) === false)
            show({
              type: "error",
              message: sk
                ? "Objednávku sa nepodarilo zopakovať. Obnovte stránku."
                : "The order couldn’t be repeated. Reload the page.",
            });
        })
      }
    >
      {sk ? "Objednať znova" : "Order again"}
    </Action>
  );
}

/** The photographer's own orders. */
export default function StudioOrders({
  orders,
  locale,
}: {
  orders: StudioOrder[];
  locale: Locales;
}) {
  const sk = locale === "sk";
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Europe/Bratislava",
  });
  return (
    <ul>
      {orders.map((order) => {
        const [first] = order.lines;
        const size = first.item.size.dimensions
          .map((side) => (side / 10).toLocaleString(locale))
          .join(" × ");
        return (
          <li
            key={order.id}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-[var(--line)] py-4"
          >
            <div className="min-w-0 flex-1 basis-64">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong className="font-semibold [overflow-wrap:anywhere]">
                  {first.quantity} × {first.name[locale]} {size} cm
                  {order.lines.length > 1 && (sk ? " a ďalšie" : " and more")}
                </strong>
                <Status
                  tone={
                    order.cancelled
                      ? "quiet"
                      : order.status === "delivered"
                        ? "ok"
                        : "info"
                  }
                >
                  {order.cancelled
                    ? sk
                      ? "Zrušená"
                      : "Cancelled"
                    : copy[locale].status[order.status]}
                </Status>
              </p>
              <p className="text-[0.9375rem] text-[var(--muted)] [overflow-wrap:anywhere]">
                {[
                  "#" + order.reference,
                  date.format(new Date(order.created)),
                  ...order.galleries,
                  order.direct &&
                    (sk ? "priamo klientovi" : "straight to the client") +
                      (order.recipient ? " " + order.recipient : ""),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {order.invoices.length > 0 && (
                <p className="flex flex-wrap gap-x-4 text-[0.9375rem]">
                  {order.invoices.map((invoice) => (
                    <a
                      key={invoice.id}
                      className="text-link"
                      download
                      href={`/api/invoices/${order.id}/${invoice.id}`}
                    >
                      {(sk ? "Faktúra " : "Invoice ") + invoice.number}
                    </a>
                  ))}
                </p>
              )}
            </div>
            <strong className="tabular-nums">
              {money(order.total, locale)}
            </strong>
            <div className="flex flex-wrap gap-2">
              <Repeat id={order.id} sk={sk} />
              <Action asChild>
                <Link
                  prefetch={false}
                  href={{ pathname: "/receipt/[id]", params: { id: order.id } }}
                >
                  {sk ? "Otvoriť" : "Open"}
                </Link>
              </Action>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
