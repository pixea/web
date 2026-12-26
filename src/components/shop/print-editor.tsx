"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
} from "@heroicons/react/24/outline";
import { useLocale, useTranslations } from "next-intl";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { PrintPair } from "@/components/print-pair";
import { cn } from "@/lib/utils";
import { Alert } from "./alert";
import { PhotoCard } from "./photo-card";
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
  copies?: number;
  soft?: boolean;
  crop?: { x: number; y: number };
};

/** Choosing photos, size and copies. The shop and the design preview both
 *  render this, so they can't drift apart. */
export function PrintEditor({
  title,
  preparing,
  instructions,
  notes,
  hint,
  photos,
  visible = photos,
  arriving = [],
  uploads,
  filters,
  accept,
  problem,
  onAdd,
  onRemove,
  onPhotoCopies,
  photoDetails,
  photoAction,
  addExtra,
  product,
  sizes,
  size,
  onSize,
  sizeExtra,
  options,
  copies,
  count,
  price,
  priceError,
  action,
}: {
  title: string;
  preparing?: boolean;
  instructions?: ReactNode;
  notes?: ReactNode;
  hint: string;
  photos: EditorPhoto[];
  /** A filtered part of the photos. */
  visible?: EditorPhoto[];
  /** Still uploading. The first can already be previewed. */
  arriving?: EditorPhoto[];
  uploads?: ReactNode;
  filters?: ReactNode;
  accept: string;
  problem?: ReactNode;
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
  /** Leave out for products such as calendars, where all photos make one. */
  onPhotoCopies?: (id: string, copies: number) => void;
  photoDetails?: (id: string) => ReactNode;
  photoAction?: (photo: EditorPhoto, image: HTMLImageElement) => ReactNode;
  addExtra?: ReactNode;
  product?: ReactNode;
  sizes: SizeOption[];
  size: string;
  onSize: (id: string) => void;
  sizeExtra?: ReactNode;
  options?: ReactNode;
  copies?: ReactNode;
  count: string;
  price?: string;
  priceError?: string;
  action: ReactNode;
}) {
  const t = useTranslations("Print");
  const orderItem = useTranslations("OrderItem");
  const locale = useLocale();
  const [selected, setSelected] = useState<string>();
  const [loaded, setLoaded] = useState<{
    src: string;
    image: HTMLImageElement;
  }>();
  const input = useRef<HTMLInputElement>(null);
  const dragging = useFileDrop((files) => {
    if (!preparing) onAdd(files);
  });
  // Photos chosen on a slow connection, before the page could react to them.
  const early = useEffectEvent(onAdd);
  useEffect(() => {
    const field = input.current;
    const files = Array.from(field?.files ?? []);
    if (!field || !files.length) return;
    field.value = "";
    early(files);
  }, []);

  const photo = photos.find(({ id }) => id === selected) ?? photos.at(-1);
  const shownPhoto = photo ?? arriving.find(({ src }) => src);
  const shown = sizes.find(({ id }) => id === size) ?? sizes[0];
  // The picture itself knows its orientation best, camera files may be turned.
  const image = loaded && loaded.src === shownPhoto?.src ? loaded.image : null;
  const shape = image
    ? { width: image.naturalWidth, height: image.naturalHeight }
    : (shownPhoto ?? {});
  const soft =
    photo?.soft ??
    (photo?.width && photo.height
      ? quality({ width: photo.width, height: photo.height }, shown) === "soft"
      : false);
  const empty = !photos.length && !arriving.length;
  const field = (
    <input
      ref={input}
      type="file"
      multiple
      disabled={preparing}
      accept={accept}
      className="sr-only"
      aria-label={empty ? orderItem("choose") : t("add")}
      onChange={(event) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = "";
        if (files.length) onAdd(files);
      }}
    />
  );
  const focus =
    "cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--link)]";

  if (empty)
    return (
      <>
        <Steps current={0} />
        <h1 className="sr-only">{title}</h1>
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-4 md:mt-10">
          <label
            className={cn(
              focus,
              "flex w-full flex-col items-center rounded-[1.5rem] border-2 border-dashed px-5 py-10 text-center md:py-12",
              dragging
                ? "border-[var(--link)] bg-[var(--tint)]"
                : "border-transparent bg-[var(--surface)]",
              preparing && "cursor-progress",
            )}
          >
            {field}
            <span className="mb-8 w-52 max-w-full sm:w-64">
              <PrintPair />
            </span>
            <span className="btn btn-main min-w-52" role="status">
              {!preparing && <PlusIcon aria-hidden className="size-5" />}
              {preparing
                ? t("preparing")
                : dragging
                  ? t("drop")
                  : orderItem("choose")}
            </span>
            <span
              className={cn(
                "mt-2 hidden text-[var(--muted)] md:block",
                (dragging || preparing) && "invisible",
              )}
            >
              {orderItem("drop")}
            </span>
            <span className="mt-5 max-w-sm text-sm text-[var(--muted)]">
              {hint}
            </span>
          </label>
          {problem && <Alert>{problem}</Alert>}
          {addExtra}
        </div>
      </>
    );

  if (instructions)
    return (
      <>
        <Steps current={0} />
        {problem && (
          <div className="mx-auto max-w-4xl">
            <Alert>{problem}</Alert>
          </div>
        )}
        {instructions}
        <div className="mx-auto mt-4 flex max-w-4xl justify-center md:justify-start">
          {addExtra}
        </div>
      </>
    );

  return (
    <>
      <Steps current={0} />
      <h1 className="break-words">{title}</h1>
      <div className="mt-4 flex flex-col gap-6 md:grid md:items-start md:gap-x-10 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {problem && <Alert>{problem}</Alert>}
          {shownPhoto && (
            <figure className="flex flex-col gap-1">
              <PrintRoom
                src={shownPhoto.src}
                crop={photo?.crop}
                alt={shownPhoto.name}
                type={shownPhoto.type}
                onReady={(image) =>
                  shownPhoto.src && setLoaded({ src: shownPhoto.src, image })
                }
                {...printed(shape, shown)}
                className="mb-1.5 aspect-[5/4] rounded-[1.25rem]"
              />
              <figcaption className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                <span>
                  <strong>{sizeLabel(shown, locale)} cm</strong> {t("a4")}
                </span>
                {soft && (
                  <span className="font-semibold text-[var(--danger)]">
                    {t("quality.soft")}
                  </span>
                )}
                {photo && image && photoAction?.(photo, image)}
              </figcaption>
            </figure>
          )}

          <section
            id="photos"
            tabIndex={-1}
            className="flex scroll-mt-24 flex-col gap-3 outline-none"
          >
            <div className="flex items-center justify-between gap-4">
              <h2>
                {photos.length
                  ? t("photoCount", { count: photos.length })
                  : t("photos")}
              </h2>
              {photos.length > 0 && (
                <a
                  href="#settings"
                  className="text-link gap-1 text-sm md:hidden"
                >
                  {t("settings")}
                  <ArrowDownIcon aria-hidden className="size-4" />
                </a>
              )}
            </div>
            {filters}
            {visible.length > 0 && (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-5">
                {visible.map((item) => (
                  <PhotoCard
                    key={item.id}
                    photo={item}
                    selected={item.id === photo?.id}
                    onSelect={() => setSelected(item.id)}
                    onRemove={() => onRemove(item.id)}
                    onCopies={
                      onPhotoCopies &&
                      ((value) => onPhotoCopies(item.id, value))
                    }
                  >
                    {photoDetails?.(item.id)}
                  </PhotoCard>
                ))}
              </ul>
            )}
            {uploads}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label
                className={cn(
                  "flex min-h-[var(--control)] items-center justify-center gap-1.5 rounded-[0.875rem] border-[1.5px] border-dashed border-[var(--link)] px-4 font-semibold text-[var(--link)] hover:bg-[var(--tint)]",
                  focus,
                  dragging && "bg-[var(--tint)]",
                )}
              >
                {field}
                <PlusIcon aria-hidden className="size-5" />
                {dragging ? t("drop") : t("add")}
              </label>
              {addExtra}
            </div>
            <p className="text-sm text-[var(--muted)]">{hint}</p>
          </section>
        </div>

        {/* On a phone this box dissolves, so the bar below can stay in view from
            the first photo on. */}
        <div className="contents min-w-0 md:flex md:flex-col md:gap-6">
          <div
            id="settings"
            tabIndex={-1}
            className="flex min-w-0 scroll-mt-24 flex-col gap-6 outline-none"
          >
            {photos.length > 0 && (
              <a
                href="#photos"
                className="text-link -mb-4 gap-1 self-end text-sm md:hidden"
              >
                {t("photos")}
                <ArrowUpIcon aria-hidden className="size-4" />
              </a>
            )}
            {notes}
            {product}
            <section className="flex flex-col gap-2.5">
              <h2>{t("size")}</h2>
              <SizePicker value={size} onChange={onSize} options={sizes} />
              {sizeExtra}
            </section>
            {options}
            {copies}
          </div>
          <div className="sticky bottom-0 z-[1] -mx-4 flex items-center justify-between gap-4 border-t border-[var(--line)] bg-[var(--page)] px-4 py-3 md:static md:mx-0 md:bg-transparent md:px-0 md:pt-5">
            <div aria-live="polite" className="min-w-0">
              <p className="text-sm text-[var(--muted)]">{count}</p>
              {priceError ? (
                <p className="text-sm font-medium text-[var(--danger)]">
                  {priceError}
                </p>
              ) : (
                price && (
                  <p className="text-2xl font-bold leading-tight tabular-nums">
                    {price}
                  </p>
                )
              )}
            </div>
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
  const drop = useEffectEvent(onFiles);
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
    const release = (event: DragEvent) => {
      event.preventDefault();
      depth = 0;
      setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length) drop(files);
    };
    document.addEventListener("dragenter", enter);
    document.addEventListener("dragleave", leave);
    document.addEventListener("dragover", over);
    document.addEventListener("drop", release);
    return () => {
      document.removeEventListener("dragenter", enter);
      document.removeEventListener("dragleave", leave);
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", release);
    };
  }, []);
  return dragging;
}
