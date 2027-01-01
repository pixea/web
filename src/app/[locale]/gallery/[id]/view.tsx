"use client";
import { theme, homepage, type Identity } from "@/studios/identity";
import DraftTransfer from "@/components/draft-transfer";
import { useState, useTransition, useSyncExternalStore, useRef } from "react";
import { Button, Heading, Container } from "@radix-ui/themes";
import Image from "next/image";
import {
  ArrowDownTrayIcon,
  ArrowUpIcon,
  HeartIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Link } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { formatFileSize } from "@/utils/file";
import { printLimit, splitDelivery, type Photo } from "@/studios/delivery";
import { printSelection } from "./print";

type Props = {
  gallery: {
    id: string;
    title: string;
    cover: string | null;
    deadline: string | null;
    revision: number;
  };
  studio: Identity & { name: string | null; logo: boolean };
  photos: Photo[];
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
  studio,
  photos,
  products,
  locale,
}: Props) {
  const website = studio.website && homepage(studio.website);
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
  const visible = filter ? chosen : photos.map((_, i) => i);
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
        <a
          download
          href={url(photo)}
          aria-label={(sk ? "Stiahnuť " : "Download ") + photo.name}
          className="grid place-items-center size-11 shrink-0 rounded-full hover:bg-gray-a3"
        >
          <ArrowDownTrayIcon aria-hidden className="size-5" />
        </a>
        <button
          type="button"
          aria-label={(sk ? "Obľúbená " : "Favourite ") + photo.name}
          aria-pressed={picked}
          onClick={() => toggle(i)}
          className="grid place-items-center size-11 shrink-0 rounded-full hover:bg-gray-a3"
        >
          <HeartIcon
            aria-hidden
            className={picked ? "size-6 fill-red-9 text-red-9" : "size-6"}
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
  const other = sk ? "en" : "sk";
  return (
    <Container
      size="4"
      style={studio.name ? theme(studio) : undefined}
      className={
        "w-full mt-2" + (studio.name ? " studio-theme p-4 rounded-2xl" : "")
      }
    >
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-center md:gap-12">
        <Image
          priority
          unoptimized
          alt={cover.name}
          width={1200}
          height={900}
          src={url(cover) + "&preview"}
          className="w-full max-h-[55svh] rounded-3 object-contain"
        />
        <div className="min-w-0" id="delivery" tabIndex={-1}>
          <div className="flex items-center justify-between gap-3">
            {studio.logo && (
              <Image
                unoptimized
                src={media + "&logo"}
                width={120}
                height={48}
                alt=""
                className="w-24 max-h-12 object-contain"
              />
            )}
            {studio.name && (
              <p
                className="studio-title text-xl break-words border-l-4 pl-2"
                style={{ borderColor: studio.accent ?? undefined }}
              >
                {studio.name}
              </p>
            )}
            <Link
              className="py-2 text-sm text-gray-11 hover:underline ml-auto"
              href={{ pathname: "/gallery/[id]", params: { id } }}
              locale={other}
            >
              {sk ? "English" : "Slovenčina"}
            </Link>
          </div>
          {studio.tagline && (
            <p className="text-sm text-gray-11">{studio.tagline}</p>
          )}
          {website && (
            <a
              className="text-link text-sm"
              target="_blank"
              rel="noopener noreferrer"
              href={website}
            >
              {new URL(website).hostname} ↗
            </a>
          )}
          <Heading as="h1" size="8" className="mt-1 tracking-tight">
            {gallery.title}
          </Heading>
          <p className="mt-2 text-gray-11">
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
          <div className="mt-5 flex flex-wrap gap-2">
            {parts.map((part, i) => (
              <Button asChild size="3" variant={i ? "soft" : "solid"} key={i}>
                <a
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
                  <ArrowDownTrayIcon className="size-5" />
                  {parts.length > 1
                    ? (sk ? "Časť " : "Part ") + (i + 1) + " / " + parts.length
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
              </Button>
            ))}
          </div>
          <p className="mt-2 text-sm text-gray-11">
            {sk ? "Originály sú zadarmo." : "Originals are free."}
            {parts.length > 1 &&
              (sk
                ? " Stiahnite každú časť zvlášť. Pri prerušení zopakujte iba danú časť."
                : " Save each part separately. If a download stops, retry just that part.")}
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
                      <Button
                        disabled={pending}
                        variant="soft"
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
                      </Button>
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
        className="sticky top-[4.75rem] z-[1] mt-4 mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-gray-6 bg-gray-1 py-2 sm:gap-x-4"
      >
        <h2 className="!text-base sm:!text-xl" aria-live="polite">
          {sk ? "Obľúbené" : "Favourites"} · {chosen.length}
        </h2>
        {!!chosen.length && (
          <>
            <Button size="2" variant="soft" onClick={() => setFilter(!filter)}>
              {filter
                ? sk
                  ? "Všetky"
                  : "Show all"
                : sk
                  ? "Iba obľúbené"
                  : "Only favourites"}
            </Button>
            <Button
              size="2"
              variant="ghost"
              color="gray"
              aria-label={sk ? "Zrušiť výber" : "Clear"}
              onClick={() => {
                select([]);
                setFilter(false);
              }}
            >
              {sk ? "Zrušiť" : "Clear"}
            </Button>
          </>
        )}
        <a
          href="#delivery"
          className="ml-auto grid size-11 shrink-0 place-items-center rounded-full text-blue-11 hover:bg-blue-3"
          aria-label={sk ? "Späť na sťahovanie" : "Back to downloads"}
          title={sk ? "Späť na sťahovanie" : "Back to downloads"}
        >
          <ArrowUpIcon className="size-5" aria-hidden />
        </a>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-5 lg:grid-cols-4">
        {photos.map((photo, i) => {
          const picked = chosen.includes(i);
          if (filter && !picked) return null;
          return (
            <li
              key={photo.id}
              className="min-w-0 [&_a]:scroll-mt-24 [&_button]:scroll-mt-24"
            >
              <button
                type="button"
                className="block w-full rounded-2 focus-visible:outline-blue-11"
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
                  className={`aspect-[4/3] w-full rounded-2 bg-gray-2 object-contain ${picked ? "ring-2 ring-blue-9 ring-offset-2 ring-offset-gray-1" : ""}`}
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
        className="m-auto w-full max-w-5xl max-h-[100dvh] overscroll-contain bg-gray-1 text-gray-12 sm:rounded-4 backdrop:bg-black/85"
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
            className="grid place-items-center size-11 shrink-0 rounded-full hover:bg-gray-a3"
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
              className="grid place-items-center size-11 rounded-full hover:bg-gray-a3"
              aria-label={sk ? "Predchádzajúca fotografia" : "Previous photo"}
              onClick={() => step(-1)}
            >
              <ChevronLeftIcon aria-hidden className="size-5" />
            </button>
            <span className="tabular-nums text-sm text-gray-11">
              {position + 1} / {visible.length}
            </span>
            <button
              type="button"
              className="grid place-items-center size-11 rounded-full hover:bg-gray-a3"
              aria-label={sk ? "Ďalšia fotografia" : "Next photo"}
              onClick={() => step(1)}
            >
              <ChevronRightIcon aria-hidden className="size-5" />
            </button>
          </div>
        )}
      </dialog>
    </Container>
  );
}
