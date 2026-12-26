"use client";

import { XMarkIcon } from "@heroicons/react/24/solid";
import Image from "next/image";
import { cn } from "@/lib/utils";

export function PhotoThumb({
  src,
  labels,
  selected,
  onSelect,
  onRemove,
}: {
  src: string;
  labels: { select: string; remove: string };
  selected?: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="relative size-[4.75rem]">
      <button
        type="button"
        aria-label={labels.select}
        aria-pressed={!!selected}
        onClick={onSelect}
        className={cn(
          "relative block size-full overflow-hidden rounded-[0.875rem]",
          selected && "ring-[3px] ring-[var(--link)] ring-offset-2 ring-offset-[var(--page)]",
        )}
      >
        <Image
          src={src}
          alt=""
          fill
          sizes="160px"
          unoptimized={src.startsWith("blob:")}
          className="object-cover"
        />
      </button>
      <button
        type="button"
        aria-label={labels.remove}
        onClick={onRemove}
        className="absolute right-0 top-0 flex size-9 items-start justify-end p-1"
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-white text-[#14161c] shadow">
          <XMarkIcon className="size-3.5" />
        </span>
      </button>
    </li>
  );
}
