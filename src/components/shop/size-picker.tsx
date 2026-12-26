"use client";

import { RadioCards } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import { sizeLabel, type Size } from "./print";

export type SizeOption = Size & {
  /** Such as the price. */
  detail?: string;
};

export function SizePicker({
  options,
  value,
  onChange,
}: {
  options: SizeOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  const t = useTranslations("Print");
  const locale = useLocale();
  const largest = Math.max(...options.map((o) => o.long));
  // Square root keeps the smallest size visible next to the largest.
  const scale = (cm: number, long: number) =>
    (cm / long) * Math.sqrt(long / largest) * 28;
  return (
    <RadioCards.Root
      aria-label={t("size")}
      columns="2"
      gap="2"
      value={value}
      onValueChange={onChange}
    >
      {options.map(({ id, detail, short, long }) => (
        <RadioCards.Item key={id} value={id} className="choice min-h-14 gap-3">
          <span aria-hidden className="flex w-7 shrink-0 justify-center">
            <span
              className="rounded-[2px] border-[1.5px] border-current"
              style={{ width: scale(long, long), height: scale(short, long) }}
            />
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <strong className="font-semibold">
              {sizeLabel({ id, short, long }, locale)} cm
            </strong>
            {detail && <span className="mt-0.5 text-sm">{detail}</span>}
          </span>
        </RadioCards.Item>
      ))}
    </RadioCards.Root>
  );
}
