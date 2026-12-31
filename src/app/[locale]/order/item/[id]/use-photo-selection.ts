import { useRef, useState, useSyncExternalStore } from "react";
import { formatFileSize, UNSUPPORTED_PREVIEW_EXTENSIONS } from "@/utils/file";
import { photoFit } from "@/utils/photo-fit";
import type { OrderItemFilePayload } from "@/db/validation";
import type { EditorPhoto } from "@/components/shop/print-editor";
import type { EditorView } from "@/hooks/useCart/editor";
import type useCart from "@/hooks/useCart/useCart";
import { savePiecesAction } from "@/hooks/useCart/actions";

/** Bigger originals would be slow to open just for a preview. */
const PREVIEW_LIMIT = 8 * 1024 * 1024;
const SAVE_DELAY = 350;
const noSubscription = () => () => {};

export function toPhoto(
  file: OrderItemFilePayload,
  localUrl?: string,
): EditorPhoto {
  const type = file.name.includes(".") ? file.name.split(".").pop()! : "";
  const thumb = file.hasThumbnail
    ? "/api/s3/thumbnail/" + file.s3Key
    : undefined;
  const sharp =
    thumb &&
    (file.crop || file.size <= PREVIEW_LIMIT) &&
    !UNSUPPORTED_PREVIEW_EXTENSIONS.includes(type.toLowerCase());
  return {
    id: file.id,
    crop: file.crop,
    name: file.name,
    type: type.toUpperCase(),
    detail: [type.toUpperCase(), formatFileSize(file.size)]
      .filter(Boolean)
      .join(" · "),
    thumb,
    src:
      localUrl ??
      (sharp
        ? "/api/s3/download?key=" + encodeURIComponent(file.s3Key)
        : thumb),
    width: file.metadata?.width as number | undefined,
    height: file.metadata?.height as number | undefined,
  };
}

export function usePhotoSelection(
  view: EditorView,
  save: ReturnType<typeof useCart>["save"],
  urls: Record<string, string>,
  printSize: number[] | undefined,
  numberOf: (fileId: string) => number | undefined,
) {
  const { id, productId, files } = view.item;
  // Clicks count at once and are saved together after a short pause.
  const [drafts, setDrafts] = useState<Record<string, number | undefined>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const changeCopies = (key: string, value: number, fileId?: string) => {
    setDrafts((all) => ({ ...all, [key]: value }));
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(async () => {
      await save(savePiecesAction(id, productId, value, fileId, view.cartId));
      setDrafts((all) =>
        all[key] === value ? { ...all, [key]: undefined } : all,
      );
    }, SAVE_DELAY);
  };
  const waiting = Object.values(drafts).some((value) => value !== undefined);
  const [filter, setFilter] = useState<"soft" | "crop">();
  const preference = `print-size:${id}`;
  const [keptHere, setKeptHere] = useState<string[]>([]);
  // Remembered for this visit. The server can't know it, so it starts empty.
  const remembered = useSyncExternalStore(
    noSubscription,
    () => {
      try {
        return sessionStorage.getItem(preference) ?? "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  const kept = [...remembered.split("|"), ...keptHere];
  function keepSize(key: string) {
    try {
      sessionStorage.setItem(preference, [...kept, key].join("|"));
    } catch {}
    setKeptHere((all) => [...all, key]);
  }

  const photos = files.items.map((file) => {
    const key = [file.id, productId, printSize].join("-");
    const fit = printSize && photoFit(file.metadata, printSize);
    return {
      file,
      key,
      fit: fit && kept.includes(key) ? { ...fit, soft: false } : fit,
      photo: {
        ...toPhoto(file, urls[file.id]),
        number: numberOf(file.id),
        soft: !!fit?.soft && !kept.includes(key),
        copies: drafts[file.id] ?? file.pieces ?? files.pieces ?? 1,
      },
    };
  });
  const soft = photos.filter(({ fit }) => fit?.soft);
  const cropped = photos.filter(({ fit }) => fit?.trimX || fit?.trimY);
  const visible =
    filter === "soft" && soft.length
      ? soft
      : filter === "crop" && cropped.length
        ? cropped
        : photos;

  return {
    drafts,
    changeCopies,
    waiting,
    photos,
    soft,
    cropped,
    visible,
    setFilter,
    keepSize,
  };
}
