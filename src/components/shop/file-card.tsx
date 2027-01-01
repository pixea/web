"use client";

import { XMarkIcon } from "@heroicons/react/24/solid";
import { useTranslations } from "next-intl";
import { FileNumber } from "./file-number";
import { Photo } from "./photo";
import type { EditorPhoto } from "./print-editor";

/** One uploaded file with its number. Nothing about printing yet. */
export function FileCard({
  file: { name, thumb, src, type, number, detail, progress },
  onRemove,
}: {
  file: EditorPhoto;
  onRemove: () => void;
}) {
  const t = useTranslations("Print");
  const picture = thumb ?? src;
  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <div className="relative">
        <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-[0.875rem] bg-[var(--surface)]">
          {picture ? (
            <Photo
              src={picture}
              alt=""
              sizes="256px"
              imageClassName="object-contain"
              className="size-full"
            />
          ) : (
            <span className="grid size-full place-items-center text-sm font-semibold">
              {type}
            </span>
          )}
        </span>
        {number && (
          <FileNumber className="absolute left-2 top-2">{number}</FileNumber>
        )}
        {progress !== undefined && (
          <span
            role="progressbar"
            aria-label={name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-[var(--line)]"
          >
            <span
              className="block h-full origin-left bg-[var(--link)] transition-transform"
              style={{ transform: `scaleX(${progress / 100})` }}
            />
          </span>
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
      <p className="min-w-0 text-sm" title={name}>
        <strong className="block truncate">{name}</strong>
        {detail && <span className="text-[var(--muted)]">{detail}</span>}
      </p>
    </li>
  );
}
