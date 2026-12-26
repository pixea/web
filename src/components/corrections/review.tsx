"use client";

import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import {
  adjustment,
  changes,
  type RequestItem,
} from "@/shop/corrections/compare";
import { copy, money } from "@/shop/copy";
import type { Snapshot } from "@/shop/model";
import type { Locales } from "@/i18n/locales";
import type { OrderItemFilePayload } from "@/db/validation";

export function photoUrl(
  orderId: string,
  file: OrderItemFilePayload,
  full = false,
) {
  return (
    "/api/corrections/" +
    orderId +
    "?key=" +
    encodeURIComponent(file.s3Key) +
    (full ? "" : "&preview=1")
  );
}

export function Thumbnail({
  orderId,
  file,
  fallback = true,
}: {
  orderId: string;
  file: OrderItemFilePayload;
  fallback?: boolean;
}) {
  if (!file.hasThumbnail && !fallback) return null;
  return (
    <Image
      unoptimized
      src={photoUrl(orderId, file, !file.hasThumbnail)}
      alt=""
      className="size-16 rounded-2 object-cover"
      width={64}
      height={64}
    />
  );
}

export function source(
  snapshot: Snapshot,
  flag: Pick<RequestItem, "line" | "photo">,
) {
  return snapshot.lines
    .find((line) => line.item.id === flag.line)
    ?.item.files.items.find((file) => file.id === flag.photo);
}

type Props = {
  orderId: string;
  original: Snapshot;
  flags: RequestItem[];
  answers?: string[];
  revised?: Snapshot;
  paid: number;
};

export default function Review({
  orderId,
  original,
  flags,
  answers,
  revised,
  paid,
}: Props) {
  const t = useTranslations("Correction");
  const locale = useLocale() as Locales;
  const labels = copy[locale];
  const delta = revised && changes(original, revised, locale);
  const payment = revised && adjustment(original.total, revised.total, paid);
  return (
    <div className="grid gap-3">
      {flags.map((flag, index) => {
        const file = source(original, flag);
        const line = original.lines.find(
          (entry) => entry.item.id === flag.line,
        );
        return (
          <div key={index} className="flex items-start gap-3">
            {file && <Thumbnail orderId={orderId} file={file} />}
            <div className="min-w-0 break-words">
              <strong>{file?.name ?? line?.name[locale] ?? t("order")}</strong>
              <p>
                {t("reason")} · {flag.note}
              </p>
              {answers?.[index] && (
                <p>
                  {t("answer")} · {answers[index]}
                </p>
              )}
            </div>
          </div>
        );
      })}
      {!!delta?.length && (
        <section>
          <h3 className="font-semibold">{t("changes")}</h3>
          <ul className="divide-y divide-gray-5">
            {delta.map((change, index) => {
              const field = change.field;
              const label =
                field === "payment" ||
                field === "delivery" ||
                field === "phone" ||
                field === "email"
                  ? labels[field]
                  : t(field);
              function value(input: string | number) {
                if (input === "") return "—";
                if (field === "payment" || field === "delivery")
                  return labels[
                    input as "transfer" | "collection" | "courier" | "zbox"
                  ];
                if (
                  field === "lineTotal" ||
                  field === "deliveryFee" ||
                  field === "paymentFee"
                )
                  return money(Number(input), locale);
                return input;
              }
              const isPhoto =
                field === "added" ||
                field === "removed" ||
                field === "replaced";
              const a = source(original, change),
                b = revised && source(revised, change);
              return (
                <li key={index} className="py-2 text-sm break-words">
                  <strong>
                    {label}
                    {!isPhoto && change.label && " · " + change.label}
                  </strong>
                  <div className="flex gap-2 flex-wrap items-center">
                    {isPhoto && a && <Thumbnail file={a} orderId={orderId} />}
                    <del>{value(change.before)}</del>
                    <span>→</span>
                    {isPhoto && b && <Thumbnail file={b} orderId={orderId} />}
                    <strong>{value(change.after)}</strong>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {revised && payment && (
        <dl className="grid grid-cols-[1fr_auto] gap-1 border-t border-gray-6 pt-3 text-sm tabular-nums">
          <dt>{t("before")}</dt>
          <dd>{money(original.total, locale)}</dd>
          <dt>{t("after")}</dt>
          <dd className="font-bold">{money(revised.total, locale)}</dd>
          <dt>{t("difference")}</dt>
          <dd>{money(payment.difference, locale)}</dd>
          <dt>{t("paid")}</dt>
          <dd>{money(paid, locale)}</dd>
          <dt>{t(payment.balance < 0 ? "credit" : "balance")}</dt>
          <dd>{money(Math.abs(payment.balance), locale)}</dd>
        </dl>
      )}
    </div>
  );
}
