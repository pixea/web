"use client";

import { useState, useTransition } from "react";
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import type { Locales } from "@/i18n/locales";
import { reviewDelivery } from "@/shop/invoices/actions";
import type { Delivery } from "@/shop/verteco/queue";

const labels = {
  sk: {
    ready: "Čaká na odoslanie",
    sending: "Odosiela sa",
    unknown: "Overte odoslanie",
    pending: "Čaká na doručenie",
    failed: "Nedoručené",
    delivered: "Doručené",
  },
  en: {
    ready: "Ready to send",
    sending: "Sending",
    unknown: "Check submission",
    pending: "In transit",
    failed: "Delivery failed",
    delivered: "Delivered",
  },
};

export default function DeliveryStatus({
  delivery,
  orderId,
  locale,
  enabled,
  today,
}: {
  delivery: Delivery;
  orderId: string;
  locale: Locales;
  enabled: boolean;
  today: boolean;
}) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const sk = locale === "sk";
  const { state, report, sentAt, deliveredAt, providerId } = delivery;
  const send =
    state === "ready" || (state === "unknown" && delivery.reason === "absent");
  const warning =
    report?.outcome === "rejected" ||
    report?.outcome === "accepted_with_reservations" ||
    report?.c5ResponseCode === "AB" ||
    report?.c5ResponseCode === "RE";
  const alert = state === "failed" || state === "unknown";
  const Icon = alert
    ? ExclamationTriangleIcon
    : state === "delivered"
      ? CheckCircleIcon
      : ClockIcon;
  const format = (at: string) =>
    new Intl.DateTimeFormat(sk ? "sk-SK" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Europe/Bratislava",
    }).format(new Date(at));
  let fs = sk ? "Čaká na potvrdenie" : "Pending";
  if (warning) fs = sk ? "Skontrolujte hlásenie" : "Review report";
  else if (
    report?.state === "reported" &&
    !report.outcome &&
    !report.c5ResponseCode
  )
    fs = sk ? "Čaká na potvrdenie C5" : "Awaiting C5 response";
  else if (report?.state === "reported") fs = sk ? "Nahlásené" : "Reported";
  else if (report?.state === "not_required")
    fs = sk ? "Nevyžaduje sa" : "Not required";
  else if (state === "failed" && !report)
    fs = sk ? "Nepotvrdené" : "Unconfirmed";
  const settledReport =
    report?.state === "not_required" ||
    (!warning &&
      (report?.outcome === "accepted" || report?.c5ResponseCode === "AP"));
  const complete =
    (state === "delivered" && settledReport) ||
    (state === "failed" &&
      (!providerId ||
        (delivery.reason === "rejected" && !sentAt) ||
        settledReport));
  const canReview = enabled && !complete && (!send || today);
  return (
    <div className="mt-2 grid gap-1 rounded-3 border border-gray-6 bg-gray-2 px-3 py-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span role="status" className="flex items-center gap-1.5 font-medium">
          <Icon
            aria-hidden
            className={
              "size-4 shrink-0 " +
              (alert
                ? "text-red-11"
                : state === "delivered"
                  ? "text-green-11"
                  : "text-blue-11")
            }
          />
          Peppol · {labels[locale][state]}
        </span>
        {canReview && !send && (
          <button
            disabled={pending}
            className="-my-2 flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-2 text-blue-11 hover:bg-blue-4"
            aria-label={sk ? "Overiť doručenie" : "Check delivery"}
            onClick={() => submit(false)}
          >
            <ArrowPathIcon
              className={"size-4 " + (pending ? "animate-spin" : "")}
              aria-hidden
            />
          </button>
        )}
      </div>
      {providerId && (
        <details className="text-gray-11">
          <summary
            className={
              "cursor-pointer py-1 hover:underline" +
              (warning ? " font-medium text-red-11" : "")
            }
          >
            {sk ? "Finančná správa" : "Tax report"} · {fs}
          </summary>
          <div
            id={"report-" + delivery.invoiceId}
            className="grid scroll-mt-64 gap-1 py-1 text-xs tabular-nums [overflow-wrap:anywhere]"
          >
            {sentAt && (
              <p>
                {sk ? "Odoslané" : "Sent"} · {format(sentAt)}
              </p>
            )}
            {deliveredAt && (
              <p>
                {sk ? "Doručené" : "Delivered"} · {format(deliveredAt)}
              </p>
            )}
            {report?.reportedAt && (
              <p>
                {sk ? "Hlásenie" : "Reported"} · {format(report.reportedAt)}
              </p>
            )}
            {report?.c5ResponseCode && <p>C5 · {report.c5ResponseCode}</p>}
            <p>Verteco · {providerId}</p>
          </div>
        </details>
      )}
      {canReview && send && (
        <button
          className="min-h-11 w-fit cursor-pointer font-medium text-blue-11 hover:underline"
          disabled={pending}
          onClick={() => submit(true)}
        >
          {sk ? "Odoslať cez Verteco" : "Send via Verteco"}
        </button>
      )}
      {(state === "failed" || (send && !today)) && (
        <p className="text-gray-11">
          {sk
            ? "Overte doklad vo Verteco."
            : "Review this document in Verteco."}
        </p>
      )}
      {failed && (
        <p role="alert" className="text-red-11">
          {sk ? "Stav sa nepodarilo overiť." : "Could not confirm the status."}
        </p>
      )}
    </div>
  );

  function submit(send: boolean) {
    start(async () =>
      setFailed(
        !(await reviewDelivery(orderId, delivery.invoiceId, send).catch(
          () => false,
        )),
      ),
    );
  }
}
