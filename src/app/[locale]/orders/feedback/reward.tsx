"use client";

import { useState } from "react";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import type { Preferences } from "@/shop/settings/preferences";
import { Setting } from "../../settings/forms";

export function RewardForm({
  value,
  revision,
  used,
  locale,
}: {
  value: Preferences["reward"];
  revision: number;
  /** Price of the prints that discounts were used on. */
  used: number;
  locale: Locales;
}) {
  const sk = locale === "sk";
  const [percent, setPercent] = useState(String(value.percent));
  const rate = percent.trim() ? Number(percent) : NaN;
  const known = Number.isInteger(rate) && rate >= 0 && rate <= 20;
  const of = (cents: number) => Math.round((cents * (known ? rate : 0)) / 100);
  return (
    <Setting
      name="reward"
      saved={value}
      value={{ percent: rate }}
      revision={revision}
      sk={sk}
      problem={
        sk
          ? "Zadajte celé percentá od 0 do 20."
          : "Enter whole percent from 0 to 20."
      }
    >
      <label className="grid gap-1.5 font-semibold">
        {sk ? "Zľava za odpoveď so súhlasom" : "Discount for quotable feedback"}
        <span className="flex items-center gap-2 font-normal">
          <input
            type="number"
            min={0}
            max={20}
            className="input w-24 text-right"
            value={percent}
            onChange={({ target }) => setPercent(target.value)}
          />
          %
        </span>
      </label>
      <div className="rounded-xl bg-[var(--surface)] p-4" aria-live="polite">
        {!known || !rate ? (
          <p>
            {sk
              ? "Pri 0 % sa zákazníkom žiadna zľava neponúka."
              : "At 0%, customers aren’t offered a discount."}
          </p>
        ) : (
          <>
            <p>
              {sk
                ? `Pri tlači fotiek za ${money(2000, locale)} zákazník ušetrí ${money(of(2000), locale)}.`
                : `On photo prints for ${money(2000, locale)}, the customer saves ${money(of(2000), locale)}.`}
            </p>
            {used > 0 && (
              <p className="mt-1 text-sm text-[var(--muted)]">
                {sk
                  ? `Pri objednávkach, ktoré zľavu využili, by to spolu bolo ${money(of(used), locale)}.`
                  : `For the orders that used a discount, it would total ${money(of(used), locale)}.`}
              </p>
            )}
          </>
        )}
      </div>
      <p className="text-sm text-[var(--muted)]">
        {sk
          ? "Zmena platí len pre nové odpovede, rozdané zľavy ostanú rovnaké. Zľavu dostane aj ten, kto kritizuje."
          : "A change applies to new responses only, and given discounts stay the same. Criticism earns the discount too."}
      </p>
    </Setting>
  );
}
