import {
  ArrowDownTrayIcon,
  DocumentTextIcon,
  PrinterIcon,
} from "@heroicons/react/24/outline";
import RefundForm from "./refund";
import { refunds } from "@/shop/refunds/ledger";
import { fioCredentials } from "@/shop/fio";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { remaining } from "@/shop/invoices/allocation";
import { documents, enabled } from "@/shop/invoices/ledger";
import {
  day,
  supported,
  structuredRequired,
  terms,
} from "@/shop/invoices/model";
import type { AcceptedOrder } from "@/shop/orders";
import { configured } from "@/shop/verteco/client";
import { deliveries } from "@/shop/verteco/queue";
import DeliveryStatus from "./delivery";
import { Issue, Resend } from "./actions";
import { BillingSummary } from "./billing";

export default async function Documents({
  order,
  locale,
  staff = false,
}: {
  order: AcceptedOrder;
  locale: Locales;
  staff?: boolean;
}) {
  const { billing, payment } = order.snapshot.checkout;

  const current = await documents(getDb().$client, order.id);
  const active =
    staff && enabled(process.env) && order.snapshot.invoicePolicy === "PX-SK-1";
  if (!current.length && (!active || order.cancelledAt)) return null;
  const returns =
    active &&
    process.env.PIXEA_FIO_MODE === "match" &&
    fioCredentials(process.env) &&
    current.some((doc) => doc.kind === "correction")
      ? await refunds(getDb().$client, order.id)
      : [];
  const sk = locale === "sk";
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
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const today = day(new Date().getTime());
  const structured = !!billing && structuredRequired(billing, today);
  const ready = active && configured(process.env);
  const sent =
    staff &&
    current.some((doc) => doc.snapshot.structuredDelivery === "verteco")
      ? await deliveries(getDb().$client, order.id)
      : [];
  const advance = payment === "transfer" && order.paid && !deposit && !issued;
  return (
    <section
      id="documents"
      className={
        staff
          ? "grid scroll-mt-24 gap-3 border-t border-gray-6 pt-5"
          : "scroll-mt-24 space-y-3"
      }
    >
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <DocumentTextIcon aria-hidden className="size-5" />
        {sk ? "Doklady" : "Documents"}
      </h2>
      {active && billing && <BillingSummary buy={billing} locale={locale} />}
      {staff &&
        !order.cancelledAt &&
        ["new", "processed", "prepared"].includes(order.status) &&
        billing && (
          <p className="text-sm text-gray-11">
            {sk
              ? "K zásielke priložte vytlačenú faktúru."
              : "Include the printed invoice with the shipment."}
          </p>
        )}
      {current.length > 0 && (
        <ul className="divide-y divide-gray-6">
          {current.map((doc) => (
            <li
              key={doc.id}
              id={staff ? "invoice-" + doc.id : undefined}
              className="scroll-mt-24 py-2 first:pt-0 last:pb-0"
            >
              <a
                download
                href={
                  "/api/invoices/" + encodeURIComponent(order.id) + "/" + doc.id
                }
                className="flex min-h-12 items-center justify-between gap-3 rounded-2 py-1 text-blue-11 hover:underline"
              >
                <span className="grid gap-1">
                  <span className="font-semibold">
                    {terms[locale][doc.kind]} · PDF
                  </span>
                  <span className="text-sm tabular-nums">{doc.number}</span>
                </span>
                <ArrowDownTrayIcon className="size-5 shrink-0" aria-hidden />
              </a>
              <p className="mt-1 text-sm text-gray-11 tabular-nums">
                {date.format(new Date(doc.issueDate))} ·{" "}
                {money(doc.grossCents, locale)}
              </p>
              {doc.snapshot.advance && (
                <p className="mt-1 text-sm">
                  {sk ? "Po odpočítaní preddavku" : "After the advance"} ·{" "}
                  {money(doc.balanceCents, locale)}
                </p>
              )}
              {doc.snapshot.original && (
                <p className="mt-1 text-sm [overflow-wrap:anywhere]">
                  {doc.snapshot.original.reason} ·{" "}
                  {doc.snapshot.original.number}
                </p>
              )}
              {sent
                .filter((row) => row.invoiceId === doc.id)
                .map((delivery) => (
                  <DeliveryStatus
                    key={delivery.invoiceId}
                    delivery={delivery}
                    orderId={order.id}
                    locale={locale}
                    enabled={ready}
                    today={doc.issueDate === today}
                  />
                ))}
              {staff && (
                <div className="flex flex-wrap items-center gap-x-4">
                  {doc.kind === "supply" && (
                    <a
                      href={
                        "/api/invoices/" +
                        encodeURIComponent(order.id) +
                        "/" +
                        doc.id +
                        "?print=1"
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-blue-11 hover:underline"
                    >
                      <PrinterIcon aria-hidden className="size-4" />
                      {sk ? "Otvoriť na tlač" : "Open to print"}
                    </a>
                  )}
                  {active && (
                    <Resend
                      orderId={order.id}
                      locale={locale}
                      id={doc.id}
                      structured={doc.snapshot.structuredDelivery === "verteco"}
                    />
                  )}
                </div>
              )}
              {returns
                .filter((refund) => refund.creditId === doc.id)
                .map((refund) => (
                  <RefundForm
                    key={refund.id ?? doc.id}
                    orderId={order.id}
                    refund={refund}
                    locale={locale}
                  />
                ))}
            </li>
          ))}
        </ul>
      )}
      {active &&
        (billing ? (
          <>
            {billing.type === "business" && !structured && (
              <p className="text-sm text-gray-11">
                {sk
                  ? "Overte povinnosť odoslať eFaktúru."
                  : "Check whether structured delivery is required."}
              </p>
            )}
            {structured && !ready ? (
              <p role="status" className="text-sm text-gray-11">
                {sk
                  ? "Vyžaduje sa eFaktúra. Pred vystavením overte spôsob doručenia."
                  : "A structured invoice is required. Review delivery before issuing."}
              </p>
            ) : !supported(order.snapshot) || targets?.length === 0 ? (
              <p role="status" className="text-sm text-gray-11">
                {sk
                  ? "Doklady si vyžadujú individuálnu kontrolu."
                  : "This order needs manual invoice review."}
              </p>
            ) : (
              total > 0 &&
              (!order.cancelledAt || issued) && (
                <Issue
                  key={last?.id ?? "first"}
                  locale={locale}
                  orderId={order.id}
                  revision={order.revision}
                  total={advance ? (order.settledCents ?? total) : total}
                  structured={structured}
                  advance={advance}
                  min={deposit?.supplyDate ?? day(order.created)}
                  max={today}
                  credit={
                    issued && last && targets
                      ? {
                          targets,
                          originalId: issued.id,
                          number: issued.number,
                          previousId: last.id,
                        }
                      : undefined
                  }
                />
              )
            )}
          </>
        ) : (
          <p className="text-sm text-gray-11">
            {sk ? "Chýbajú fakturačné údaje." : "Billing details are missing."}
          </p>
        ))}
    </section>
  );
}
