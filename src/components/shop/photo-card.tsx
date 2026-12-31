"use client";

import { XMarkIcon } from "@heroicons/react/24/solid";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Copies } from "./copies";
import { FileNumber } from "./file-number";
import { Photo } from "./photo";
import type { EditorPhoto } from "./print-editor";

export function PhotoCard({
  photo: { name, thumb, type, copies, number },
  open,
  onRemove,
  onCopies,
}: {
  photo: EditorPhoto;
  /** Wraps the picture in whatever opens it. */
  open: (picture: ReactNode) => ReactNode;
  onRemove: () => void;
  onCopies?: (copies: number) => void;
}) {
  const t = useTranslations("Print");
  return (
    <li className="flex min-w-0 flex-col gap-2">
      <div className="relative" title={name}>
        {open(
          <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-[0.875rem]">
            {thumb ? (
              <Photo src={thumb} alt="" sizes="256px" className="size-full" />
            ) : (
              <span className="flex size-full flex-col items-center justify-center gap-1 bg-[var(--surface)] p-2 text-sm font-semibold">
                {type}
                <span className="line-clamp-2 break-all text-center font-normal">
                  {name}
                </span>
              </span>
            )}
          </span>,
        )}
        {number && (
          <FileNumber className="pointer-events-none absolute left-2 top-2">
            {number}
          </FileNumber>
        )}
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
