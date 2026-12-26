"use client";

import { PhotoIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Alert } from "./alert";
import { Copies } from "./copies";
import { PhotoThumb } from "./photo-thumb";
import { printed, quality, sizeLabel } from "./print";
import { PrintRoom } from "./print-room";
import { SizePicker, type SizeOption } from "./size-picker";
import { Steps } from "./steps";

export type EditorPhoto = {
  id: string;
  name: string;
  /** Sharp picture for the big preview. */
  src?: string;
  thumb?: string;
  /** File type, shown when there is no picture. */
  type?: string;
  /** Real pixels, once known. */
  width?: number;
  height?: number;
  /** 0 to 100 while uploading. */
  progress?: number;
};

/** Choosing photos, size and copies. The shop and the design preview both
 *  render this, so they can't drift apart. */
export function PrintEditor({
  title,
  back,
  hint,
  photos,
  opening = 0,
  accept,
  problem,
  onAdd,
  onRemove,
  photoAction,
  photoExtra,
  sizes,
  size,
  onSize,
  options,
  copies,
  onCopies,
  total,
  action,
}: {
  title: string;
  back?: ReactNode;
  hint: string;
  photos: EditorPhoto[];
  opening?: number;
  accept: string;
  problem?: ReactNode;
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
  /** Extra control for the photo being shown. */
  photoAction?: (id: string) => ReactNode;
  photoExtra?: ReactNode;
  sizes: SizeOption[];
  size: string;
  onSize: (id: string) => void;
  options?: ReactNode;
  copies: number;
  onCopies: (copies: number) => void;
  total: number;
  action: ReactNode;
}) {
  const t = useTranslations("Print");
  const locale = useLocale();
  const format = useFormatter();
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string>();
  const [natural, setNatural] = useState<{
    src: string;
    width: number;
    height: number;
  }>();
  const dragging = useFileDrop(onAdd);

  const photo = photos.find(({ id }) => id === selected) ?? photos.at(-1);
  const shown = sizes.find(({ id }) => id === size) ?? sizes[0];
  // The picture itself knows its orientation best, camera files may be turned.
  const shape =
    natural && natural.src === photo?.src ? natural : (photo ?? {});
  const rating =
    photo?.width && photo.height
      ? quality({ width: photo.width, height: photo.height }, shown)
      : undefined;

  return (
    <>
      <Steps current={0} />
      <div className="flex items-center justify-between gap-4">
        <h1 className="min-w-0 break-words">{title}</h1>
        {back}
      </div>
      <div className="mt-4 grid items-start gap-x-10 gap-y-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {photo ? (
            <figure className="flex flex-col gap-1">
              <PrintRoom
                src={photo.src}
                alt={photo.name}
                type={photo.type}
                onReady={(pixels) =>
                  photo.src && setNatural({ src: photo.src, ...pixels })
                }
                {...printed(shape, shown)}
                className="mb-1.5 aspect-[5/4] rounded-[1.25rem]"
              />
              <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                <span>
                  <strong>{sizeLabel(shown, locale)} cm</strong> {t("a4")}
                </span>
                <span
                  role="status"
                  className={cn(
                    "font-semibold",
                    rating === "soft"
                      ? "text-[var(--danger)]"
                      : "text-[var(--ok)]",
                  )}
                >
                  {rating && t(`quality.${rating}`)}
                </span>
              </figcaption>
              {photoAction?.(photo.id)}
            </figure>
          ) : (
            <button
              type="button"
              onClick={() => input.current?.click()}
              className={cn(
                "flex aspect-[5/4] flex-col items-center justify-center gap-4 rounded-[1.25rem] border-2 border-dashed p-6 text-center",
                dragging
                  ? "border-[var(--link)] bg-[var(--tint)]"
                  : "border-transparent bg-[var(--surface)] hover:border-[var(--edge)]",
              )}
            >
              <PhotoIcon aria-hidden className="size-10 text-[var(--muted)]" />
              <span>{dragging ? t("drop") : t("empty")}</span>
              <span className="btn btn-main">{t("add")}</span>
            </button>
          )}

          <section className="flex flex-col gap-3">
            <div>
              <h2>{t("photos")}</h2>
              <p className="text-sm text-[var(--muted)]">{hint}</p>
            </div>
            <ul className="flex flex-wrap gap-2.5">
              {photos.map((item) => (
                <PhotoThumb
                  key={item.id}
                  photo={item}
                  selected={item.id === photo?.id}
                  onSelect={() => setSelected(item.id)}
                  onRemove={() => onRemove(item.id)}
                />
              ))}
              {Array.from({ length: opening }, (_, index) => (
                <li
                  key={"opening" + index}
                  className="skeleton size-[5.25rem] rounded-[0.875rem]"
                />
              ))}
              {(photos.length > 0 || opening > 0) && (
                <li className="h-[5.25rem]">
                  <button
                    type="button"
                    disabled={opening > 0}
                    onClick={() => input.current?.click()}
                    className={cn(
                      "flex h-full items-center justify-center gap-1.5 rounded-[0.875rem] border-[1.5px] border-dashed border-[var(--link)] px-4 font-semibold text-[var(--link)] hover:bg-[var(--tint)]",
                      dragging && "bg-[var(--tint)]",
                    )}
                  >
                    <PlusIcon aria-hidden className="size-5" />
                    {dragging ? t("drop") : t("add")}
                  </button>
                </li>
              )}
            </ul>
            <input
              ref={input}
              type="file"
              multiple
              accept={accept}
              hidden
              aria-label={t("add")}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (files.length) onAdd(files);
              }}
            />
            {photoExtra}
            {problem && <Alert>{problem}</Alert>}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section>
            <h2 className="mb-2.5">{t("size")}</h2>
            <SizePicker value={shown.id} onChange={onSize} options={sizes} />
          </section>
          {options}
          <section>
            <h2 className="mb-2.5">{t("copies")}</h2>
            <div className="flex flex-wrap items-center gap-3">
              <Copies value={copies} onChange={onCopies} />
              <span className="text-[var(--muted)]">{t("ofEach")}</span>
            </div>
          </section>
          <div className="sticky bottom-0 z-[1] -mx-4 flex items-center justify-between gap-4 border-t border-[var(--line)] bg-[var(--page)] px-4 py-3 md:static md:mx-0 md:bg-transparent md:px-0 md:pt-5">
            <p aria-live="polite">
              <span className="block text-sm text-[var(--muted)]">
                {t("printCount", { count: photos.length * copies })}
              </span>
              <strong className="text-2xl leading-tight tabular-nums">
                {format.number(total, { style: "currency", currency: "EUR" })}
              </strong>
            </p>
            {action}
          </div>
        </div>
      </div>
    </>
  );
}

/** Lets people drop files anywhere on the page. */
function useFileDrop(onFiles: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false);
  const latest = useRef(onFiles);
  useEffect(() => {
    latest.current = onFiles;
  });
  useEffect(() => {
    let depth = 0;
    const enter = (event: DragEvent) => {
      event.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (event: DragEvent) => event.preventDefault();
    const drop = (event: DragEvent) => {
      event.preventDefault();
      depth = 0;
      setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length) latest.current(files);
    };
    document.addEventListener("dragenter", enter);
    document.addEventListener("dragleave", leave);
    document.addEventListener("dragover", over);
    document.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("dragenter", enter);
      document.removeEventListener("dragleave", leave);
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", drop);
    };
  }, []);
  return dragging;
}
