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
    <li className="relative aspect-square">
      <button
        type="button"
        aria-label={labels.select}
        aria-pressed={!!selected}
        onClick={onSelect}
        className={cn(
          "relative block size-full overflow-hidden rounded-4",
          selected && "ring-[3px] ring-blue-9 ring-offset-2",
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
        className="absolute right-0 top-0 flex size-11 items-center justify-center"
      >
        <span className="flex size-7 items-center justify-center rounded-full bg-gray-1 text-gray-12 shadow">
          <XMarkIcon className="size-4" />
        </span>
      </button>
    </li>
  );
}
