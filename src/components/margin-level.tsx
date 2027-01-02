"use client";

import { Popover } from "@radix-ui/themes";
import { useLocale } from "next-intl";
import { useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { marginLevel, type Preferences } from "@/shop/settings/preferences";

export const levelName = (sk: boolean) =>
  sk
    ? { good: "Dobrá", middle: "Stredná", low: "Nízka" }
    : { good: "Good", middle: "Medium", low: "Low" };

/** A margin in the colour the shop gave it. Pointing at it or pressing it
 *  says why, with a way to the setting. */
export function MarginLevel({
  ratio,
  limits,
}: {
  ratio: number;
  limits: Preferences["margin"];
}) {
  const locale = useLocale();
  const sk = locale === "sk";
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const level = marginLevel(ratio, limits);
  const shown = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(ratio);
  const hover =
    (next: boolean) =>
    ({ pointerType }: { pointerType: string }) => {
      if (pointerType !== "mouse") return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setOpen(next), next ? 150 : 250);
    };
  const why = sk
    ? {
        good: `Dobrá marža je od ${limits.good} %.`,
        middle: `Stredná marža je od ${limits.low} % do ${limits.good} %.`,
        low: `Nízka marža je pod ${limits.low} %.`,
      }
    : {
        good: `A good margin starts at ${limits.good}%.`,
        middle: `A medium margin is from ${limits.low}% to ${limits.good}%.`,
        low: `A low margin is under ${limits.low}%.`,
      };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger>
        <button
          type="button"
          className="margin-level"
          data-level={level}
          aria-label={`${shown}, ${levelName(sk)[level]}. ${sk ? "Vysvetliť" : "Explain"}`}
          onPointerEnter={hover(true)}
          onPointerLeave={hover(false)}
        >
          {shown}
        </button>
      </Popover.Trigger>
      <Popover.Content
        size="2"
        maxWidth="260px"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onPointerEnter={hover(true)}
        onPointerLeave={hover(false)}
      >
        <strong>{levelName(sk)[level]}</strong>
        <p className="mt-1 text-sm">{why[level]}</p>
        <Link
          prefetch={false}
          href={{ pathname: "/settings", query: { section: "margin" } }}
          className="text-link mt-2 inline-flex min-h-9 items-center"
        >
          {sk ? "Nastaviť hranice marže" : "Set margin limits"}
        </Link>
      </Popover.Content>
    </Popover.Root>
  );
}
