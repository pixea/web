import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

export function OrderSummary({
  prints,
  total,
  delivery,
  children,
}: {
  prints: number;
  total: number;
  /** Delivery is priced in the next step. */
  delivery?: boolean;
  /** The main button and any note below the total. */
  children: ReactNode;
}) {
  const t = useTranslations("Print");
  const format = useFormatter();
  const money = format.number(total, { style: "currency", currency: "EUR" });
  return (
    <aside className="panel flex flex-col gap-4">
      <h2>{t("summary")}</h2>
      <dl className="flex flex-col gap-2.5">
        <div className="flex justify-between gap-4">
          <dt>{t("printCount", { count: prints })}</dt>
          <dd>{money}</dd>
        </div>
        {delivery && (
          <div className="flex justify-between gap-4">
            <dt>{t("delivery")}</dt>
            <dd className="text-[var(--muted)]">{t("next")}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4 border-t border-[var(--edge)] pt-3 text-lg font-bold tabular-nums">
          <dt>{t("total")}</dt>
          <dd>{money}</dd>
        </div>
      </dl>
      {children}
    </aside>
  );
}
