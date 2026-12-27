import type { Locales } from "@/i18n/locales";
import { money, percentage } from "@/shop/copy";

export function LinePrice({
  locale,
  cents,
  before,
  percent,
}: {
  locale: Locales;
  cents: number;
  before?: number;
  percent?: number;
}) {
  if (!percent || !before || before === cents)
    return money(before ?? cents, locale);
  return (
    <span className="grid justify-items-end gap-1">
      {money(cents, locale)}
      <span className="text-sm font-medium text-[var(--ok)]">
        <s className="mr-1.5 text-[var(--muted)]">{money(before, locale)}</s>−
        {percentage(percent, locale)}
      </span>
    </span>
  );
}
