"use client";
import { useState, useTransition, useSyncExternalStore, useRef } from "react";
import { Button, Heading, Container } from "@radix-ui/themes";
import Image from "next/image";
import {
  ArrowDownTrayIcon,
  HeartIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Link } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { formatFileSize } from "@/utils/file";
import { splitDelivery, type Photo } from "@/studios/delivery";
import { printSelection } from "./print";

type Props = {
  gallery: {
    id: string;
    title: string;
    cover: string | null;
    revision: number;
  };
  studio: { name: string | null; accent: string | null; logo: boolean };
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

export default function View({
  gallery,
  studio,
  photos,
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
  const [active, setActive] = useState<Photo>();
  const media = "/api/gallery/" + id + "?v=" + revision;
  const url = (photo: Photo) => media + "&photo=" + photo.id;
  const selected = chosen.length ? chosen.map((i) => photos[i]) : photos;
  const only = chosen.length ? chosen.join(",") : null;
  const parts = splitDelivery(selected);
  const cover = photos.find((photo) => photo.id === gallery.cover) ?? photos[0];
  const size = formatFileSize(photos.reduce((sum, p) => sum + p.size, 0));
  const other = sk ? "en" : "sk";
  return (
    <Container size="4" className="w-full mt-2">
      <div className="grid gap-5 md:grid-cols-[1.4fr_1fr] md:items-center md:gap-10">
        <Image
          priority
          unoptimized
          alt={cover.name}
          width={1200}
          height={900}
          src={url(cover) + "&preview"}
          className="w-full max-h-[50vh] rounded-3 bg-gray-3 object-contain"
        />
        <div>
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
                className="text-sm font-bold break-all border-l-4 pl-2"
                style={{ borderColor: studio.accent ?? undefined }}
              >
                {studio.name}
              </p>
            )}
            <Link
              className="text-sm text-gray-11 hover:underline ml-auto"
              href={{ pathname: "/gallery/[id]", params: { id } }}
              locale={other}
            >
              {sk ? "English" : "Slovenčina"}
            </Link>
          </div>
          <Heading size="8" className="mt-1 break-words">
            {gallery.title}
          </Heading>
          <p className="mt-2 text-gray-11">
            {sk ? "Fotografie" : "Photos"} · {photos.length} · {size}
          </p>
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
            {sk
              ? "Originály sú zadarmo. Pri prerušení stiahnite danú časť znova."
              : "Originals are free. If a download stops, retry that part."}
          </p>
          {!!products.length && (
            <details className="mt-5 border-t border-gray-6 pt-4">
              <summary className="cursor-pointer font-medium text-blue-11">
                {sk ? "Objednať tlač" : "Order prints"} · {selected.length}
              </summary>
              {products.map((product) => {
                const tooFew = selected.length < product.min;
                const tooMany =
                  product.max !== undefined && selected.length > product.max;
                return (
                  <div
                    key={product.id}
                    className="mt-3 flex flex-wrap gap-2 items-center justify-between"
                  >
                    <span>{product.name}</span>
                    {tooFew || tooMany ? (
                      <span className="text-sm text-gray-11">
                        {tooFew
                          ? (sk ? "Minimálny počet" : "Minimum") +
                            " · " +
                            product.min
                          : (sk ? "Maximálny počet" : "Maximum") +
                            " · " +
                            product.max}
                      </span>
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
      <div className="mt-7 mb-4 flex flex-wrap items-center gap-3 border-b border-gray-6 pb-3">
        <Heading size="4">
          {sk ? "Obľúbené" : "Favourites"} · {chosen.length}
        </Heading>
        {!!chosen.length && (
          <>
            <Button size="2" variant="soft" onClick={() => setFilter(!filter)}>
              {filter
                ? sk
                  ? "Všetky fotografie"
                  : "Show all"
                : sk
                  ? "Iba obľúbené"
                  : "Only favourites"}
            </Button>
            <Button
              size="2"
              variant="ghost"
              color="gray"
              onClick={() => {
                select([]);
                setFilter(false);
              }}
            >
              {sk ? "Zrušiť výber" : "Clear"}
            </Button>
          </>
        )}
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-5 lg:grid-cols-4">
        {photos.map((photo, i) => {
          const picked = chosen.includes(i);
          if (filter && !picked) return null;
          return (
            <li key={photo.id} className="min-w-0">
              <button
                type="button"
                className="block w-full"
                onClick={() => {
                  setActive(photo);
                  dialog.current?.showModal();
                }}
              >
                <Image
                  unoptimized
                  width={640}
                  height={480}
                  src={url(photo) + "&preview"}
                  alt={photo.name}
                  className="aspect-[4/3] w-full rounded-2 bg-gray-3 object-contain"
                />
              </button>
              <div className="flex items-center">
                <p
                  className="truncate mr-auto text-sm text-gray-11"
                  title={photo.name}
                >
                  {photo.name}
                </p>
                <a
                  download
                  href={url(photo)}
                  aria-label={(sk ? "Stiahnuť " : "Download ") + photo.name}
                  className="grid place-items-center size-10 shrink-0"
                >
                  <ArrowDownTrayIcon className="size-5" />
                </a>
                <button
                  type="button"
                  aria-label={(sk ? "Obľúbená " : "Favourite ") + photo.name}
                  aria-pressed={picked}
                  onClick={() => {
                    select(
                      picked ? chosen.filter((n) => n !== i) : [...chosen, i],
                    );
                    if (picked && chosen.length === 1) setFilter(false);
                  }}
                  className="grid place-items-center size-10 shrink-0"
                >
                  <HeartIcon
                    className={
                      picked ? "size-6 fill-red-9 text-red-9" : "size-6"
                    }
                  />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <dialog
        ref={dialog}
        className="m-auto bg-panel-solid p-3 rounded-3 backdrop:bg-black/70"
      >
        <button
          className="ml-auto block p-2"
          aria-label={sk ? "Zavrieť" : "Close"}
          onClick={() => dialog.current?.close()}
        >
          <XMarkIcon className="size-6" />
        </button>
        {active && (
          <Image
            unoptimized
            src={url(active) + "&preview"}
            alt={active.name}
            width={1200}
            height={900}
            className="max-h-[75vh] max-w-full object-contain"
          />
        )}
      </dialog>
    </Container>
  );
}
