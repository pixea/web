"use client";

import { XMarkIcon } from "@heroicons/react/24/solid";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";
import type { EditorPhoto } from "./print-editor";

export function PhotoThumb({
  photo: { name, thumb, type, progress },
  selected,
  onSelect,
  onRemove,
}: {
  photo: EditorPhoto;
  selected?: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("Print");
  return (
    <li className="relative size-[5.25rem]">
      <button
        type="button"
        title={name}
        aria-label={t("select", { name })}
        aria-pressed={!!selected}
        onClick={onSelect}
        className={cn(
          "relative block size-full overflow-hidden rounded-[0.875rem]",
          selected &&
            "ring-[3px] ring-[var(--link)] ring-offset-2 ring-offset-[var(--page)]",
        )}
      >
        {thumb ? (
          <Photo src={thumb} alt="" sizes="160px" className="size-full" />
        ) : (
          <span
            className={cn(
              "flex size-full items-center justify-center bg-[var(--surface)] text-sm font-semibold",
              progress !== undefined && "skeleton !flex",
            )}
          >
            {type}
          </span>
        )}
      </button>
      {progress !== undefined && (
        <span
          role="progressbar"
          aria-label={t("uploading", { name })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="pointer-events-none absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-[#14161c] ring-1 ring-white"
        >
          <span
            className="block h-full origin-left bg-white transition-transform"
            style={{ transform: `scaleX(${progress / 100})` }}
          />
        </span>
      )}
      <button
        type="button"
        aria-label={t("removePhoto", { name })}
        onClick={onRemove}
        className="absolute right-0 top-0 flex size-11 items-start justify-end p-1"
      >
        <span className="flex size-7 items-center justify-center rounded-full bg-white text-[#14161c] shadow">
          <XMarkIcon className="size-4" />
        </span>
      </button>
    </li>
  );
}
