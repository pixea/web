"use client";
import DraftTransfer from "@/components/draft-transfer";
import { useState, useTransition, useSyncExternalStore, useRef } from "react";
import Image from "next/image";
import {
  ArrowDownTrayIcon,
  ArrowUpIcon,
  HeartIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import type { Locales } from "@/i18n/locales";
import { PixeaLogo } from "../pixea";
import { plural } from "@/utils/plural";
import { formatFileSize } from "@/utils/file";
import { printLimit, splitDelivery, type Photo } from "@/studios/delivery";
import { printSelection } from "./print";
import SendSelection from "./send";

type Props = {
  gallery: {
    id: string;
    title: string;
    cover: string | null;
    deadline: string | null;
    revision: number;
  };
  photos: Photo[];
  download: boolean;
  /** How many photos the photographer asked for. */
  agreed: number | null;
  /** Previews carry the studio's name. */
  marked: boolean;
  photographer: string | null;
  products: {
    id: string;
    name: string;
    min: number;
    max?: number;
    updated: string;
  }[];
  locale: Locales;
};

function limitLabel(sk: boolean, min: number, max: number) {
  const count = Number.isFinite(max) ? max : min;
  const range =
    min === max
      ? String(min)
      : !Number.isFinite(max)
        ? (sk ? "aspoň " : "at least ") + min
        : min === 1
          ? (sk ? "najviac " : "up to ") + max
          : min + (sk ? " až " : "–") + max;
  if (!sk) return `Select ${range} ${count === 1 ? "photo" : "photos"}`;
  const unit =
    count === 1 ? "fotografiu" : count < 5 ? "fotografie" : "fotografií";
  return `Vyberte ${range} ${unit}`;
}

export default function View({
  gallery,
  photos,
  download,
  agreed,
  marked,
  photographer,
  products,
  locale,
}: Props) {
  const sk = locale === "sk";
  const { id, revision } = gallery;
  const storage = "favourites-" + id + "-" + revision;
  const [changes, setChosen] = useState<number[]>();
  const stored = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("storage", onChange);
      return () => window.removeEventListener("storage", onChange);
    },
    () => {
      try {
        return sessionStorage.getItem(storage);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const saved = new Set(stored?.split(","));
  const chosen =
    changes ?? photos.flatMap((_, i) => (saved.has(String(i)) ? [i] : []));
  function select(indexes: number[]) {
    const ordered = indexes.sort((a, b) => a - b);
    setChosen(ordered);
    try {
      sessionStorage.setItem(storage, ordered.join(","));
    } catch {}
  }
  const [filter, setFilter] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState<number>();
  const [section, setSection] = useState<string>();
  const sections = [...new Set(photos.flatMap((photo) => photo.section ?? []))];
  const visible = filter
    ? chosen
    : photos.flatMap((photo, i) =>
        section === undefined || photo.section === section ? [i] : [],
      );
  const position = active === undefined ? -1 : visible.indexOf(active);
  function step(direction: number) {
    setActive(
      visible[(position + direction + visible.length) % visible.length],
    );
  }
  function toggle(index: number) {
    const picked = chosen.includes(index);
    if (picked && filter && index === active && chosen.length > 1) step(1);
    if (picked && chosen.length === 1) setFilter(false);
    select(picked ? chosen.filter((n) => n !== index) : [...chosen, index]);
  }
  const media = "/api/gallery/" + id + "?v=" + revision;
  const url = (photo: Photo) =>
    media + "&photo=" + photo.id + "&locale=" + locale;
  function actions(i: number) {
    const photo = photos[i];
    const picked = chosen.includes(i);
    return (
      <>
        {download && (
          <a
            download
            href={url(photo)}
            aria-label={(sk ? "Stiahnuť " : "Download ") + photo.name}
            className="grid place-items-center size-11 shrink-0 rounded-full hover:bg-[var(--tint)]"
          >
            <ArrowDownTrayIcon aria-hidden className="size-5 shrink-0" />
          </a>
        )}
        <button
          type="button"
          aria-label={(sk ? "Obľúbená " : "Favourite ") + photo.name}
          aria-pressed={picked}
          onClick={() => toggle(i)}
          className="grid place-items-center size-11 shrink-0 rounded-full hover:bg-[var(--tint)]"
        >
          <HeartIcon
            aria-hidden
            className={
              picked ? "size-6 fill-current text-[var(--link)]" : "size-6"
            }
          />
        </button>
      </>
    );
  }
  const selected = chosen.length ? chosen.map((i) => photos[i]) : photos;
  const only = chosen.length ? chosen.join(",") : null;
  const parts = splitDelivery(selected);
  const cover = photos.find((photo) => photo.id === gallery.cover) ?? photos[0];
  const size = formatFileSize(photos.reduce((sum, p) => sum + p.size, 0));
  return (
    <>
      <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)] md:gap-10 lg:gap-16">
        <Image
          priority
          unoptimized
          alt={cover.name}
          width={1200}
          height={900}
          src={url(cover) + "&preview"}
          className="max-h-[58svh] w-full rounded-2xl object-contain"
        />
        <div className="min-w-0" id="delivery" tabIndex={-1}>
          <h1 className="display break-words text-[var(--link)]">
            {gallery.title}
          </h1>
          <p className="mt-3 text-gray-11">
            {sk ? "Fotografie" : "Photos"} · {photos.length} · {size}
          </p>
          <DraftTransfer
            sk={sk}
            target={{ kind: "favourites", galleryId: id, revision }}
            value={chosen}
            load={select}
          />
          {gallery.deadline && (
            <p className="mt-1 text-sm text-gray-11">{gallery.deadline}</p>
          )}
          {agreed !== null && (
            <p className="mt-3 font-medium" aria-live="polite">
              {sk
                ? `Fotograf čaká na výber ${agreed} ${agreed === 1 ? "fotky" : "fotiek"}. `
                : `Your photographer asked you to pick ${plural(agreed, "photo", "photos")}. `}
              {chosen.length === agreed
                ? sk
                  ? "Máte ich všetky."
                  : "You have them all."
                : chosen.length < agreed
                  ? (sk ? "Zostáva " : "Still to pick: ") +
                    (agreed - chosen.length) +
                    "."
                  : sk
                    ? `Máte o ${chosen.length - agreed} viac.`
                    : `You have ${chosen.length - agreed} too many.`}
            </p>
          )}
          {marked && (
            <p className="mt-3 text-gray-11">
              {sk
                ? "Toto sú náhľady na výber. Fotky bez nápisu dostanete od fotografa."
                : "These are previews to choose from. Your photographer will give you the photos without the writing."}
            </p>
          )}
          {download && (
            <>
              <div className="mt-5 flex flex-wrap gap-2">
                {parts.map((part, i) => (
                  <a
                    key={i}
                    className={i ? "btn btn-quiet" : "btn btn-main"}
                    download
                    href={
                      selected.length === 1
                        ? url(selected[0])
                        : media +
                          "&part=" +
                          (i + 1) +
                          "&locale=" +
                          locale +
                          (only ? "&only=" + only : "")
                    }
                  >
                    <ArrowDownTrayIcon className="size-5 shrink-0" />
                    {parts.length > 1
                      ? (sk ? "Časť " : "Part ") +
                        (i + 1) +
                        " / " +
                        parts.length
                      : only
                        ? sk
                          ? "Stiahnuť výber"
                          : "Download favourites"
                        : sk
                          ? "Stiahnuť všetko"
                          : "Download all"}
                    {" · "}
                    {formatFileSize(part.size)}
                  </a>
                ))}
              </div>
              <p className="mt-2 text-sm text-gray-11">
                {sk ? "Originály sú zadarmo." : "Originals are free."}
                {parts.length > 1 &&
                  (sk
                    ? " Stiahnite každú časť zvlášť. Pri prerušení zopakujte iba danú časť."
                    : " Save each part separately. If a download stops, retry just that part.")}
              </p>
            </>
          )}
          <p className="mt-2 text-sm text-gray-11">
            {sk
              ? "Fotograf vidí, či je galéria otvorená a fotky stiahnuté. Srdcia vidí až po odoslaní výberu."
              : "The photographer can see whether the gallery was opened and downloaded. Hearts stay with you until you send them."}
          </p>
          {!!products.length && (
            <details className="mt-5 border-t border-gray-6 pt-4">
              <summary className="cursor-pointer py-2 font-semibold text-blue-11">
                {chosen.length
                  ? sk
                    ? "Vytlačiť výber"
                    : "Print favourites"
                  : sk
                    ? "Objednať tlač"
                    : "Order prints"}{" "}
                · {selected.length}
              </summary>
              <p className="mt-1 flex items-center gap-2 text-sm text-gray-11">
                {sk ? "Tlač a doručenie" : "Printed and delivered by"}
                <PixeaLogo width={54} />
              </p>
              {products.map((product) => {
                const limit = printLimit(selected.length, product);
                return (
                  <div
                    key={product.id}
                    className="mt-3 flex flex-wrap gap-2 items-center justify-between"
                  >
                    <span>{product.name}</span>
                    {limit ? (
                      <a
                        href="#photos"
                        onClick={() => setFilter(false)}
                        className="py-2 text-sm text-blue-11 hover:underline"
                      >
                        {limitLabel(sk, limit.min, limit.max)}
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={pending}
                        className="btn btn-quiet"
                        onClick={() =>
                          start(async () => {
                            setFailed(false);
                            await printSelection(
                              id,
                              revision,
                              only,
                              product.id,
                              product.updated,
                            );
                            setFailed(true);
                          })
                        }
                      >
                        {sk ? "Upraviť" : "Open editor"}
                      </button>
                    )}
                  </div>
                );
              })}
              {failed && (
                <p role="alert" className="mt-2 text-red-11">
                  {sk
                    ? "Ponuka alebo galéria sa zmenila. Obnovte stránku."
                    : "The offer or gallery changed. Reload this page."}
                </p>
              )}
            </details>
          )}
        </div>
      </div>
      <div
        id="photos"
        tabIndex={-1}
        className="sticky top-0 z-[1] mt-6 mb-4 md:mt-10 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-gray-6 bg-gray-1 py-2 sm:gap-x-4"
      >
        <h2 className="!text-base sm:!text-xl" aria-live="polite">
          {sk ? "Obľúbené" : "Favourites"} · {chosen.length}
        </h2>
        {!!chosen.length && (
          <>
            <button
              type="button"
              className="min-h-11 rounded-xl bg-[var(--tint)] px-3 text-sm font-medium text-[var(--link)]"
              onClick={() => setFilter(!filter)}
            >
              {filter
                ? sk
                  ? "Všetky"
                  : "Show all"
                : sk
                  ? "Iba obľúbené"
                  : "Only favourites"}
            </button>
            <button
              type="button"
              className="min-h-11 px-2 text-sm text-gray-11 hover:underline"
              aria-label={sk ? "Zrušiť výber" : "Clear"}
              onClick={() => {
                select([]);
                setFilter(false);
              }}
            >
              {sk ? "Zrušiť" : "Clear"}
            </button>
          </>
        )}
        {!!chosen.length && (
          <SendSelection
            id={id}
            sk={sk}
            photographer={photographer}
            photos={chosen.map((i) => ({
              ...photos[i],
              src: url(photos[i]) + "&preview",
            }))}
          />
        )}
        <a
          href="#delivery"
          className="ml-auto grid size-11 shrink-0 place-items-center rounded-full text-blue-11 hover:bg-[var(--tint)]"
          aria-label={sk ? "Späť na sťahovanie" : "Back to downloads"}
          title={sk ? "Späť na sťahovanie" : "Back to downloads"}
        >
          <ArrowUpIcon className="size-5 shrink-0" aria-hidden />
        </a>
      </div>
      {sections.length > 0 && !filter && (
        <div
          role="group"
          aria-label={sk ? "Časti galérie" : "Parts of the gallery"}
          className="mb-4 flex flex-wrap gap-2"
        >
          {[undefined, ...sections].map((name) => (
            <button
              key={name ?? ""}
              type="button"
              aria-pressed={section === name}
              onClick={() => setSection(name)}
              className="min-h-11 rounded-xl border border-gray-6 px-4 font-medium aria-pressed:border-[var(--link)] aria-pressed:bg-[var(--tint)] aria-pressed:text-[var(--link)]"
            >
              {name ?? (sk ? "Všetky fotky" : "All photos")}
            </button>
          ))}
        </div>
      )}
      <ul
        className={
          "grid grid-cols-2 gap-3 md:gap-5 " +
          (visible.length > 2 ? "sm:grid-cols-3 lg:grid-cols-4" : "")
        }
      >
        {photos.map((photo, i) => {
          const picked = chosen.includes(i);
          if (!visible.includes(i)) return null;
          return (
            <li
              key={photo.id}
              className="min-w-0 [&_a]:scroll-mt-24 [&_button]:scroll-mt-24"
            >
              <button
                type="button"
                className="block w-full rounded-lg focus-visible:outline-blue-11"
                aria-haspopup="dialog"
                onClick={() => {
                  setActive(i);
                  dialog.current?.showModal();
                }}
              >
                <Image
                  unoptimized
                  width={640}
                  height={480}
                  src={url(photo) + "&preview"}
                  alt={photo.name}
                  className={`aspect-[4/3] w-full rounded-lg bg-gray-2 object-contain ${picked ? "ring-2 ring-blue-9 ring-offset-2 ring-offset-gray-1" : ""}`}
                />
              </button>
              <div className="flex items-center">
                <p
                  className="truncate mr-auto text-sm text-gray-11"
                  title={photo.name}
                >
                  {photo.name}
                </p>
                {actions(i)}
              </div>
            </li>
          );
        })}
      </ul>
      <dialog
        ref={dialog}
        aria-label={gallery.title}
        onClose={() => setActive(undefined)}
        onKeyDown={(event) => {
          if (event.altKey || event.metaKey || event.ctrlKey) return;
          if (event.key === "ArrowRight") step(1);
          if (event.key === "ArrowLeft") step(-1);
        }}
        className="m-auto w-full max-w-5xl max-h-[100dvh] overscroll-contain bg-gray-1 text-gray-12 sm:rounded-2xl backdrop:bg-black/85"
      >
        <div className="flex items-center px-3 py-1 gap-2">
          <span
            className="mr-auto truncate text-sm font-medium"
            aria-live="polite"
          >
            {active !== undefined && photos[active].name}
          </span>
          {active !== undefined && actions(active)}
          <button
            type="button"
            className="grid place-items-center size-11 shrink-0 rounded-full hover:bg-[var(--tint)]"
            aria-label={sk ? "Zavrieť" : "Close"}
            onClick={() => dialog.current?.close()}
          >
            <XMarkIcon aria-hidden className="size-6" />
          </button>
        </div>
        {active !== undefined && (
          <Image
            key={active}
            unoptimized
            loading="eager"
            src={url(photos[active]) + "&preview"}
            alt={photos[active].name}
            width={1200}
            height={900}
            className="w-full h-auto max-h-[calc(100dvh-7rem)] object-contain"
          />
        )}
        {visible.length > 1 && (
          <div className="flex items-center justify-center gap-6 py-2">
            <button
              type="button"
              className="grid place-items-center size-11 rounded-full hover:bg-[var(--tint)]"
              aria-label={sk ? "Predchádzajúca fotografia" : "Previous photo"}
              onClick={() => step(-1)}
            >
              <ChevronLeftIcon aria-hidden className="size-5 shrink-0" />
            </button>
            <span className="tabular-nums text-sm text-gray-11">
              {position + 1} / {visible.length}
            </span>
            <button
              type="button"
              className="grid place-items-center size-11 rounded-full hover:bg-[var(--tint)]"
              aria-label={sk ? "Ďalšia fotografia" : "Next photo"}
              onClick={() => step(1)}
            >
              <ChevronRightIcon aria-hidden className="size-5 shrink-0" />
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
