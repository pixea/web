"use client";

import { RadioCards } from "@radix-ui/themes";

export type SizeOption = { id: string; label: string; detail?: string };

export function SizePicker({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: SizeOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <RadioCards.Root
      aria-label={label}
      columns="2"
      gap="3"
      size="2"
      value={value}
      onValueChange={onChange}
    >
      {options.map((option) => (
        <RadioCards.Item
          key={option.id}
          value={option.id}
          className="min-h-[4.5rem] justify-start text-left data-[state=checked]:bg-blue-3"
        >
          <span className="flex flex-col">
            <strong className="text-lg leading-snug">{option.label}</strong>
            {option.detail && <span className="text-base">{option.detail}</span>}
          </span>
        </RadioCards.Item>
      ))}
    </RadioCards.Root>
  );
}
