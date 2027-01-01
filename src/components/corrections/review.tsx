"use client";

import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import {
  priceChange,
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
      className="size-16 rounded-2 object-cover shrink-0"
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
  const instructions = useTranslations("Instructions");
  const locale = useLocale() as Locales;
  const labels = copy[locale];
  const delta = revised && changes(original, revised, locale);
  return (
    <div className="grid gap-3">
      {flags.map((flag, index) => {
        const file = source(original, flag);
        const line = original.lines.find(
          (entry) => entry.item.id === flag.line,
        );
        return (
          <div key={index} className="flex items-start gap-3 text-sm">
            {file && <Thumbnail orderId={orderId} file={file} />}
            <div className="min-w-0 break-words">
              <strong>{file?.name ?? line?.name[locale] ?? t("order")}</strong>
              <p className="mt-1">
                <span className="text-gray-11">{t("reason")} · </span>
                {flag.note}
              </p>
              {answers?.[index] && (
                <p className="mt-1 font-medium">
                  <span className="text-blue-11">{t("answer")} · </span>
                  {answers[index]}
                </p>
              )}
            </div>
          </div>
        );
      })}
      {!!delta?.length && (
        <section>
          <h3 className="font-semibold text-lg mt-1 sm:mt-2">{t("changes")}</h3>
          <ul className="divide-y divide-gray-5">
            {delta.map((change, index) => {
              const field = change.field;
              const label =
                field === "payment" ||
                field === "delivery" ||
                field === "phone" ||
                field === "email"
                  ? labels[field]
                  : field === "comment"
                    ? instructions("note")
                    : t(field);
              function value(input: string | number) {
                if (input === "") return "—";
                if (field === "payment" || field === "delivery")
                  return labels[
                    input as
                      | "transfer"
                      | "collection"
                      | "courier"
                      | "zbox"
                      | "personal"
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
                <li
                  key={index}
                  className="grid gap-0.5 sm:gap-1 py-1.5 sm:py-2 text-sm break-words sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:items-center"
                >
                  <strong>
                    {label}
                    {!isPhoto && change.label && " · " + change.label}
                  </strong>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                    <div className="text-gray-11 flex flex-wrap items-center justify-end text-right gap-2">
                      {isPhoto && a && <Thumbnail file={a} orderId={orderId} />}
                      <span className="min-w-0 whitespace-pre-wrap">
                        {value(change.before)}
                      </span>
                    </div>
                    <span className="text-gray-11">→</span>
                    <div className="font-semibold flex flex-wrap items-center gap-2">
                      {isPhoto && b && <Thumbnail file={b} orderId={orderId} />}
                      <span className="min-w-0 whitespace-pre-wrap">
                        {value(change.after)}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {revised && (
        <div className="text-sm tabular-nums [&_dd]:text-right">
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 bg-blue-2 rounded-3 border border-blue-5 p-3 sm:p-4">
            <dt>{t("before")}</dt>
            <dd>{money(original.total, locale)}</dd>
            <dt>{t("after")}</dt>
            <dd>{money(revised.total, locale)}</dd>
            <dt className="font-semibold border-t border-blue-5 mt-1 pt-2">
              {t("difference")}
            </dt>
            <dd className="font-semibold border-t border-blue-5 mt-1 pt-2">
              {original.total === revised.total
                ? t("unchanged")
                : priceChange(original.total, revised.total, locale)}
            </dd>
          </dl>
          {paid > 0 && (
            <dl className="flex justify-between gap-2 text-gray-11 px-3 sm:px-4 mt-2">
              <dt>{t("paid")}</dt>
              <dd>{money(paid, locale)}</dd>
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
