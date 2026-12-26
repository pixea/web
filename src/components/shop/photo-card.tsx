"use client";

import { XMarkIcon } from "@heroicons/react/24/solid";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Copies } from "./copies";
import { Photo } from "./photo";
import type { EditorPhoto } from "./print-editor";

export function PhotoCard({
  photo: { name, thumb, type, copies },
  selected,
  onSelect,
  onRemove,
  onCopies,
  children,
}: {
  photo: EditorPhoto;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onCopies?: (copies: number) => void;
  children?: ReactNode;
}) {
  const t = useTranslations("Print");
  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <div className="relative">
        <button
          type="button"
          title={name}
          aria-label={t("select", { name })}
          aria-pressed={selected}
          onClick={onSelect}
          className={cn(
            "relative block aspect-[4/3] w-full overflow-hidden rounded-[0.875rem]",
            selected &&
              "ring-[3px] ring-[var(--link)] ring-offset-2 ring-offset-[var(--page)]",
          )}
        >
          {thumb ? (
            <Photo src={thumb} alt="" sizes="256px" className="size-full" />
          ) : (
            <span className="flex size-full items-center justify-center bg-[var(--surface)] text-sm font-semibold">
              {type}
            </span>
          )}
        </button>
        <button
          type="button"
          aria-label={t("removePhoto", { name })}
          onClick={onRemove}
          className="absolute right-0 top-0 flex size-11 items-start justify-end p-1.5"
        >
          <span className="flex size-7 items-center justify-center rounded-full bg-white text-[#14161c] shadow">
            <XMarkIcon aria-hidden className="size-4" />
          </span>
        </button>
      </div>
      <p className="truncate text-sm font-medium" title={name}>
        {name}
      </p>
      {children}
      {onCopies && (
        <Copies
          className="mt-auto w-full max-w-44"
          label={t("copiesOf", { name })}
          value={copies ?? 1}
          onChange={onCopies}
        />
      )}
    </li>
  );
}
