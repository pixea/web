"use client";

import { MinusIcon, PlusIcon } from "@heroicons/react/24/outline";
import { IconButton } from "@radix-ui/themes";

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
    <div role="group" aria-label={labels.group} className="flex items-center gap-3">
      <IconButton
        type="button"
        size="4"
        variant="outline"
        color="gray"
        highContrast
        aria-label={labels.fewer}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <MinusIcon className="size-5" />
      </IconButton>
      <output className="min-w-10 text-center text-xl font-bold tabular-nums">
        {value}
      </output>
      <IconButton
        type="button"
        size="4"
        variant="outline"
        color="gray"
        highContrast
        aria-label={labels.more}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <PlusIcon className="size-5" />
      </IconButton>
    </div>
  );
}
