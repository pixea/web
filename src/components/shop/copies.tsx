"use client";

import { MinusIcon, PlusIcon } from "@heroicons/react/24/outline";

const button =
  "flex size-11 items-center justify-center rounded-[0.875rem] hover:bg-[var(--surface)] disabled:text-[var(--edge)] disabled:hover:bg-transparent";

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
      className="inline-flex items-center rounded-[0.875rem] shadow-[inset_0_0_0_1px_var(--edge)]"
    >
      <button
        type="button"
        className={button}
        aria-label={labels.fewer}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <MinusIcon aria-hidden className="size-4 stroke-2" />
      </button>
      <output className="min-w-9 text-center font-bold tabular-nums">{value}</output>
      <button
        type="button"
        className={button}
        aria-label={labels.more}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <PlusIcon aria-hidden className="size-4 stroke-2" />
      </button>
    </div>
  );
}
