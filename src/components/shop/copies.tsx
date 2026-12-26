"use client";

import { MinusIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

const button =
  "press flex size-[var(--control)] shrink-0 items-center justify-center rounded-[0.8125rem] [@media(hover:hover)]:hover:bg-[var(--surface)] disabled:text-[var(--edge)] disabled:!bg-transparent";
const max = 999;

export function Copies({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const t = useTranslations("Print");
  const input = useRef<HTMLInputElement>(null);
  // Lets the field be empty while someone types a new number.
  const [typing, setTyping] = useState<string>();

  const step = (by: number) => {
    onChange(value + by);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // A tiny nudge up or down confirms each click.
    input.current?.animate(
      [{ opacity: 0.6, transform: `translateY(${by * 0.15}em)` }, {}],
      { duration: 200, easing: "ease-out" },
    );
  };

  return (
    <div
      role="group"
      aria-label={t("copies")}
      className="inline-flex items-center rounded-[0.875rem] border border-[var(--edge)]"
    >
      <button
        type="button"
        className={button}
        aria-label={t("fewer")}
        disabled={value <= 1}
        onClick={() => step(-1)}
      >
        <MinusIcon aria-hidden className="size-5 stroke-2" />
      </button>
      <input
        ref={input}
        aria-label={t("copies")}
        inputMode="numeric"
        autoComplete="off"
        className="h-[var(--control)] w-12 rounded-md bg-transparent text-center text-lg font-bold tabular-nums"
        value={typing ?? value}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          const text = event.target.value.replace(/\D/g, "").slice(0, 3);
          setTyping(text);
          if (Number(text)) onChange(Number(text));
        }}
        onBlur={() => setTyping(undefined)}
      />
      <button
        type="button"
        className={button}
        aria-label={t("more")}
        disabled={value >= max}
        onClick={() => step(1)}
      >
        <PlusIcon aria-hidden className="size-5 stroke-2" />
      </button>
    </div>
  );
}
