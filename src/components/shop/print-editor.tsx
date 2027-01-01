"use client";

import { ChevronDownIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useLocale, useTranslations } from "next-intl";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { PrintPair } from "@/components/print-pair";
import { Photo } from "./photo";
import { cn } from "@/lib/utils";
import { Alert } from "./alert";
import { FileCard } from "./file-card";
import { PhotoCard } from "./photo-card";
import { printed, quality, sizeLabel } from "./print";
import { useReady } from "@/hooks/useReady";
import { PrintRoom } from "./print-room";
import { SizePicker, type SizeOption } from "./size-picker";
import { StepBar, Steps, type Target } from "./steps";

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
  /** Its place in the whole order. */
  number?: number;
  /** Format and size of the file. */
  detail?: string;
  /** Percent, while it uploads. */
  progress?: number;
};

/** The files alone, then the print settings and the photos with their copies. */
export type Panel = "files" | "settings" | "photos";
const panels: Panel[] = ["files", "settings", "photos"];

/** How many photos the settings show before "+3" opens them all. */
const STRIP = 5;

/** The first two steps: the files, then what to print from them. The photos
 *  with their copies and crops wait behind one button. The shop and the design
 *  preview both render this, so they can't drift apart. */
export function PrintEditor({
  title,
  panel,
  onPanel,
  home = "settings",
  back,
  files,
  earlier = [],
  onRemoveEarlier,
  onContinue,
  preparing,
  instructions,
  notes,
  hint,
  photos,
  visible = photos,
  arriving = [],
  uploads,
  uploadStatus,
  notice,
  filters,
  accept,
  problem,
  onAdd,
  onRemove,
  onPhotoCopies,
  photoDetails = (_, picture) => picture,
  photoTools,
  photoAction,
  addExtra,
  product,
  sizes,
  size,
  onSize,
  options,
  copies,
  more,
  count,
  price,
  priceError,
  action,
}: {
  title: string;
  panel: Panel;
  onPanel: (panel: Panel) => void;
  /** What the address opens without saying more. */
  home?: Panel;
  /** Where the order came from, such as the list of items. */
  back?: Target;
  /** Where the files are, when they aren't on this page. */
  files?: Target;
  /** Files that already belong to the order. */
  earlier?: EditorPhoto[];
  onRemoveEarlier?: (id: string) => void;
  /** Moves on when there are only earlier files. */
  onContinue?: () => void;
  preparing?: boolean;
  /** Takes the place of the settings. It can open the files. */
  instructions?: false | ((openFiles: () => void) => ReactNode);
  notes?: ReactNode;
  hint: string;
  photos: EditorPhoto[];
  /** A filtered part of the photos. */
  visible?: EditorPhoto[];
  /** Still uploading. The first can already be previewed. */
  arriving?: EditorPhoto[];
  uploads?: ReactNode;
  /** The short version of the uploads, next to the settings. */
  uploadStatus?: ReactNode;
  /** Something to know about the photos, next to the settings. */
  notice?: string;
  filters?: ReactNode;
  accept: string;
  problem?: ReactNode;
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
  /** Leave out for products such as calendars, where all photos make one. */
  onPhotoCopies?: (id: string, copies: number) => void;
  /** Makes the picture open the photo. */
  photoDetails?: (id: string, picture: ReactNode) => ReactNode;
  photoTools?: ReactNode;
  photoAction?: (photo: EditorPhoto, image: HTMLImageElement) => ReactNode;
  addExtra?: ReactNode;
  product?: ReactNode;
  sizes: SizeOption[];
  size: string;
  onSize: (id: string) => void;
  options?: ReactNode;
  copies?: ReactNode;
  /** Rarely needed, so it waits behind one button. */
  more?: ReactNode;
  count: string;
  price?: string;
  priceError?: string;
  action: ReactNode;
}) {
  const t = useTranslations("Print");
  const ready = useReady();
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

  // The address remembers which part is open, so the browser's own Back and
  // Forward work and a reload, such as after an undo, stays in the same place.
  const heading = useRef<HTMLHeadingElement>(null);
  const last = useRef(panel);
  const follow = useEffectEvent(() => {
    const name = window.location.hash.slice(1).replace("print", "settings");
    onPanel(panels.find((entry) => entry === name) ?? home);
  });
  useEffect(() => {
    follow();
    const move = () => follow();
    window.addEventListener("popstate", move);
    return () => window.removeEventListener("popstate", move);
  }, []);
  useEffect(() => {
    if (last.current === panel) return;
    last.current = panel;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [panel]);
  function open(next: Panel) {
    // Without the router's own state it takes over the new address. It would
    // otherwise put the old one back with the next save.
    window.history.pushState(
      { pixeaPhotos: next === "photos" },
      "",
      "#" + (next === "settings" ? "print" : next),
    );
    onPanel(next);
  }
  const editPhotos = () => open("photos");
  const openFiles = () => open("files");

  function closePhotos() {
    // A reload or a shared #photos address has no earlier step in this tab.
    // Going back then would leave the order, often for the home page.
    if (window.history.state?.pixeaPhotos) {
      window.history.back();
      return;
    }
    window.history.replaceState(null, "", "#print");
    onPanel("settings");
  }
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

  const add = (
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
  );

  if (empty && !earlier.length)
    return (
      <>
        <Steps current={0} />
        <div className="flex flex-col items-center gap-4 md:mt-4">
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
        {back && <StepBar back={back}>{null}</StepBar>}
      </>
    );

  const total = photos.length + arriving.length;
  // With nothing new there is nothing to set either.
  if (panel === "files" || empty) {
    const all = [...earlier, ...photos, ...arriving];
    return (
      <>
        <Steps current={0} />
        {problem && <Alert>{problem}</Alert>}
        <section id="files" className="flex flex-col gap-4">
          <div>
            <h2 ref={heading} tabIndex={-1} className="outline-none">
              {t("files")}
            </h2>
            <p className="mt-1 text-[var(--muted)]">{t("filesNext")}</p>
          </div>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-5 md:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] md:gap-x-5">
            {all
              .toSorted((a, b) => (a.number ?? 0) - (b.number ?? 0))
              .map((item) => (
                <FileCard
                  key={item.id}
                  file={item}
                  onRemove={() =>
                    (earlier.includes(item) ? onRemoveEarlier : onRemove)?.(
                      item.id,
                    )
                  }
                />
              ))}
          </ul>
          {uploadStatus}
          <div>{add}</div>
          {addExtra}
        </section>
        <StepBar
          back={back}
          info={
            <p className="text-sm text-[var(--muted)]">
              {t("fileCount", { count: all.length })}
            </p>
          }
        >
          <button
            type="button"
            className="btn btn-main shrink-0"
            disabled={!ready}
            onClick={empty ? onContinue : () => open("settings")}
          >
            {orderItem("continue")}
          </button>
        </StepBar>
      </>
    );
  }

  const editing = panel === "photos";
  const bar = (back: Target, button: ReactNode) => (
    <StepBar
      back={back}
      info={
        <>
          <p className="text-sm text-[var(--muted)]">{count}</p>
          {priceError ? (
            <p className="text-sm font-medium text-[var(--danger)]">
              {priceError}
            </p>
          ) : (
            price && (
              <p className="whitespace-nowrap text-lg font-bold leading-tight tabular-nums min-[375px]:text-2xl">
                {price}
              </p>
            )
          )}
        </>
      }
    >
      {button}
    </StepBar>
  );

  return (
    <>
      <Steps current={1} links={[files ?? openFiles]} />
      {problem && <Alert>{problem}</Alert>}
      {instructions && (
        // Stays in place while the photos are open, so nothing typed is lost.
        <div hidden={editing}>
          {instructions(openFiles)}
          <div className="mt-4 w-fit">{add}</div>
          <StepBar back={back ?? openFiles}>
            <button type="button" className="btn btn-main shrink-0" disabled>
              {orderItem("continue")}
            </button>
          </StepBar>
        </div>
      )}
      {editing ? (
        <section id="photos" className="flex flex-col gap-4">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h2 ref={heading} tabIndex={-1} className="outline-none">
                {t("editing")}
              </h2>
              <p className="text-lg font-semibold">
                {t("photoCount", { count: total })}
              </p>
            </div>
            {onPhotoCopies && (
              <p className="mt-1 text-[var(--muted)]">{t("editingCopies")}</p>
            )}
            {photoTools && <div className="mt-1">{photoTools}</div>}
          </div>
          {filters}
          {visible.length > 0 && (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-3 gap-y-5 md:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] md:gap-x-5">
              {visible.map((item) => (
                <PhotoCard
                  key={item.id}
                  photo={item}
                  open={(picture) => photoDetails(item.id, picture)}
                  onRemove={() => onRemove(item.id)}
                  onCopies={
                    onPhotoCopies && ((value) => onPhotoCopies(item.id, value))
                  }
                />
              ))}
            </ul>
          )}
          {uploads}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {add}
          </div>
          {bar(
            closePhotos,
            <button
              type="button"
              className="btn btn-main shrink-0"
              onClick={closePhotos}
            >
              {t("done")}
            </button>,
          )}
        </section>
      ) : (
        !instructions && (
          <>
            <h2
              ref={heading}
              tabIndex={-1}
              className="break-words outline-none"
            >
              {title}
            </h2>
            <div className="mt-4 flex flex-col gap-6 md:grid md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:items-start md:gap-x-10">
              <div className="flex min-w-0 flex-col gap-3">
                {shownPhoto && (
                  <figure className="flex flex-col gap-1">
                    <PrintRoom
                      src={shownPhoto.src}
                      crop={photo?.crop}
                      alt={shownPhoto.name}
                      type={shownPhoto.type}
                      onReady={(image) =>
                        shownPhoto.src &&
                        setLoaded({ src: shownPhoto.src, image })
                      }
                      {...printed(shape, shown)}
                      className="mb-1.5 aspect-[3/2] rounded-[1.25rem] md:aspect-[5/4]"
                    />
                    <figcaption className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                      <span>
                        <strong>{sizeLabel(shown, locale)} cm</strong>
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
                {photos.length > 1 && (
                  <ul className="grid grid-cols-5 gap-2">
                    {photos.slice(0, STRIP).map((item, index) => {
                      const rest = photos.length - STRIP;
                      const all = index === STRIP - 1 && rest > 0;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            title={item.name}
                            aria-label={
                              all
                                ? t("editPhotos")
                                : t("select", { name: item.name })
                            }
                            aria-pressed={
                              all ? undefined : item.id === photo?.id
                            }
                            onClick={
                              all ? editPhotos : () => setSelected(item.id)
                            }
                            className={cn(
                              "relative block aspect-square w-full overflow-hidden rounded-[0.75rem]",
                              !all &&
                                item.id === photo?.id &&
                                "ring-[3px] ring-[var(--link)] ring-offset-2 ring-offset-[var(--page)]",
                            )}
                          >
                            {item.thumb ? (
                              <Photo
                                src={item.thumb}
                                alt=""
                                sizes="128px"
                                imageClassName="object-contain"
                                className="size-full"
                              />
                            ) : (
                              <span className="flex size-full items-center justify-center bg-[var(--surface)] text-sm font-semibold">
                                {item.type}
                              </span>
                            )}
                            {all && (
                              <span className="absolute inset-0 grid place-items-center bg-[var(--photo-shade)] text-lg font-bold text-white">
                                +{rest + 1}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {uploadStatus}
                <p>
                  <strong>{t("photoCount", { count: total })}</strong>
                  {notice && (
                    <span className="block text-sm text-[var(--danger)]">
                      {notice}
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                  {add}
                  <button
                    type="button"
                    className="text-link"
                    onClick={editPhotos}
                  >
                    {t("editPhotos")}
                  </button>
                </div>
              </div>

              <div className="min-w-0">
                <div id="settings" className="flex min-w-0 flex-col gap-6">
                  {notes}
                  {product}
                  <section className="flex flex-col gap-2.5">
                    <h2>{t("size")}</h2>
                    <SizePicker
                      value={size}
                      onChange={onSize}
                      options={sizes}
                    />
                  </section>
                  {options}
                  {copies}
                  {more && (
                    <details className="group">
                      <summary className="text-link cursor-pointer list-none gap-1.5 [&::-webkit-details-marker]:hidden">
                        {orderItem("moreOptions")}
                        <ChevronDownIcon
                          aria-hidden
                          className="size-4 group-open:rotate-180"
                        />
                      </summary>
                      <div className="mt-2 flex flex-col items-start gap-3">
                        {more}
                      </div>
                    </details>
                  )}
                </div>
              </div>
            </div>
            {bar(back ?? files ?? openFiles, action)}
          </>
        )
      )}
    </>
  );
}

/** Lets people drop files anywhere on the page. */
function useFileDrop(onFiles: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false);
  const drop = useEffectEvent(onFiles);
  useEffect(() => {
    let depth = 0;
    // A drag started in this document can expose the site's artwork as
    // a File in Safari and Chrome. Only accept files from outside the page.
    let internal = false;
    const start = () => {
      internal = true;
    };
    const reset = () => {
      internal = false;
      depth = 0;
      setDragging(false);
    };
    const accepts = (event: DragEvent) =>
      !internal && event.dataTransfer?.types.includes("Files");
    const enter = (event: DragEvent) => {
      if (!accepts(event)) return;
      event.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (event: DragEvent) => {
      if (accepts(event)) event.preventDefault();
    };
    const release = (event: DragEvent) => {
      const accepted = accepts(event);
      if (accepted || (internal && event.dataTransfer?.types.includes("Files")))
        event.preventDefault();
      reset();
      if (!accepted) return;
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length) drop(files);
    };
    document.addEventListener("dragstart", start, true);
    document.addEventListener("dragend", reset, true);
    document.addEventListener("dragenter", enter);
    document.addEventListener("dragleave", leave);
    document.addEventListener("dragover", over);
    document.addEventListener("drop", release);
    return () => {
      document.removeEventListener("dragstart", start, true);
      document.removeEventListener("dragend", reset, true);
      document.removeEventListener("dragenter", enter);
      document.removeEventListener("dragleave", leave);
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", release);
    };
  }, []);
  return dragging;
}
