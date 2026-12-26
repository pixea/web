"use client";

import { MinusIcon, PlusIcon } from "@heroicons/react/24/outline";
import { Bump } from "./bump";

const button =
  "press flex size-[var(--control)] items-center justify-center rounded-[0.8125rem] [@media(hover:hover)]:hover:bg-[var(--surface)] disabled:text-[var(--edge)] disabled:!bg-transparent";

export function Copies({
  value,
  onChange,
  labels,
  max = 999,
}: {
  value: number;
  onChange: (value: number) => void;
  labels: { group: string; fewer: string; more: string };
  max?: number;
}) {
  return (
    <div
      role="group"
      aria-label={labels.group}
      className="inline-flex items-center rounded-[0.875rem] border border-[var(--edge)]"
    >
      <button
        type="button"
        className={button}
        aria-label={labels.fewer}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <MinusIcon aria-hidden className="size-5 stroke-2" />
      </button>
      <output className="min-w-10 text-center text-lg font-bold tabular-nums">
        <Bump value={value} />
      </output>
      <button
        type="button"
        className={button}
        aria-label={labels.more}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <PlusIcon aria-hidden className="size-5 stroke-2" />
      </button>
    </div>
  );
}
