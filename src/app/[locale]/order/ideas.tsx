"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { FileNumber } from "@/components/shop/file-number";
import { sizeLabel, toSize } from "@/components/shop/print";
import {
  PrintPreview,
  type PreviewPhoto,
} from "@/components/shop/print-preview";
import type { Suggestion } from "@/hooks/useCart/instructions";
import type { OrderPlan } from "@/shop/instructions/plan";
import { rangeLabel } from "@/shop/request";

type Offer = { plan: OrderPlan; price: Suggestion };

/** Suggestions on the customer's own files, each with its price. */
export function Ideas({
  offers,
  photos,
  busy,
  onPick,
}: {
  offers: Offer[];
  photos: (PreviewPhoto & { number?: number; thumb?: string })[];
  busy: boolean;
  onPick: (offer: Offer) => void;
}) {
  const t = useTranslations("Instructions");
  const order = useTranslations("OrderItem");
  const format = useFormatter();
  const locale = useLocale();
  const money = (cents: number) =>
    format.number(cents / 100, { style: "currency", currency: "EUR" });
  const budget = offers[0]?.plan.budget;
  return (
    <div className="my-2 grid gap-3">
      {typeof budget === "number" && (
        <p className="text-[var(--muted)]">
          {t("within", { amount: money(budget) })}
        </p>
      )}
      <ul className="grid gap-3">
        {offers.map((offer) => (
          <li
            key={offer.price.token}
            className="grid gap-3 rounded-[1.25rem] border border-[var(--line)] p-3"
          >
            {offer.price.lines.map((line, i) => (
              <div key={i} className="flex min-w-0 items-center gap-3.5">
                <PrintPreview
                  className="w-24"
                  size={line.size}
                  photos={photos
                    .filter(
                      ({ number }) => number && line.numbers.includes(number),
                    )
                    .map((photo) => ({
                      ...photo,
                      src: photo.thumb ?? photo.src,
                    }))}
                />
                <div className="min-w-0 break-words">
                  <FileNumber className="mb-1 w-fit max-w-full">
                    {rangeLabel(line.numbers)}
                  </FileNumber>
                  <strong className="block">
                    {line.name} {sizeLabel(toSize(line.size), locale)} cm
                  </strong>
                  <p className="text-sm text-[var(--muted)]">
                    {[
                      ...line.options,
                      order(line.perPhoto ? "printCount" : "setCount", {
                        count: line.quantity,
                      }),
                    ].join(" · ")}
                  </p>
                  {line.soft > 0 && (
                    <p className="text-sm text-[var(--danger)]">
                      {t("soft", { count: line.soft })}
                    </p>
                  )}
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3">
              <p>
                <strong className="text-xl tabular-nums">
                  {money(offer.price.cents)}
                </strong>{" "}
                <span className="text-sm text-[var(--muted)]">
                  {t("delivery")}
                </span>
              </p>
              <button
                type="button"
                className="btn btn-main shrink-0"
                disabled={busy}
                aria-busy={busy}
                onClick={() => onPick(offer)}
              >
                {t("pick")}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
