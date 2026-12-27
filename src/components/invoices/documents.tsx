import {
  ArrowDownTrayIcon,
  DocumentTextIcon,
} from "@heroicons/react/24/outline";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { documents, enabled } from "@/shop/invoices/ledger";
import { day, supported, terms } from "@/shop/invoices/model";
import type { AcceptedOrder } from "@/shop/orders";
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
  const sk = locale === "sk";
  const issued = current.find((d) => d.kind === "supply");
  const deposit = current.find((d) => d.kind === "advance");
  const last = current.at(-1);
  const total =
    last?.snapshot.original?.revisedCents ?? issued?.grossCents ?? order.total;
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const advance = payment === "transfer" && order.paid && !deposit && !issued;
  return (
    <section
      id="documents"
      className={
        staff
          ? "grid gap-3 border-t border-gray-6 pt-5"
          : "scroll-mt-24 space-y-3"
      }
    >
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <DocumentTextIcon aria-hidden className="size-5" />
        {sk ? "Doklady" : "Documents"}
      </h2>
      {active && billing && <BillingSummary buy={billing} locale={locale} />}
      {current.length > 0 && (
        <ul className="divide-y divide-gray-6">
          {current.map((doc) => (
            <li key={doc.id} className="py-2 first:pt-0 last:pb-0">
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
              {active && (
                <Resend orderId={order.id} locale={locale} id={doc.id} />
              )}
            </li>
          ))}
        </ul>
      )}
      {active &&
        (billing ? (
          <>
            {billing.type === "business" && (
              <p className="text-sm text-gray-11">
                {sk
                  ? "Overte povinnosť odoslať eFaktúru."
                  : "Check whether structured delivery is required."}
              </p>
            )}
            {!supported(order.snapshot) ? (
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
                  advance={advance}
                  min={deposit?.supplyDate ?? day(order.created)}
                  max={day(new Date().getTime())}
                  credit={
                    issued && last
                      ? {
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
