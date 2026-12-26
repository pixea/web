import type { ReactNode } from "react";

/** Prices, the total and the one button that moves the order on. */
export function OrderSummary({
  title,
  rows,
  total,
  children,
  live,
}: {
  title: string;
  rows: ReactNode;
  total: readonly [label: string, price: string];
  children?: ReactNode;
  /** Reads out the total when a choice changes it. */
  live?: boolean;
}) {
  return (
    <section className="panel flex min-w-0 flex-col gap-3 tabular-nums md:sticky md:top-24">
      <h2>{title}</h2>
      {rows}
      <p
        className="mt-1 flex justify-between gap-3 border-t border-[var(--edge)] pt-3 text-lg font-bold"
        aria-live={live ? "polite" : undefined}
        aria-atomic={live || undefined}
      >
        {total[0]}
        <span className="whitespace-nowrap">{total[1]}</span>
      </p>
      {children}
    </section>
  );
}

export function SummaryRow({ label, price }: { label: string; price: string }) {
  return (
    <p className="flex justify-between gap-3">
      {label}
      <span className="whitespace-nowrap">{price}</span>
    </p>
  );
}
