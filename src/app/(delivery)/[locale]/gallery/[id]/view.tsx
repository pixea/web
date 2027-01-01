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
import { formatFileSize } from "@/utils/file";
import { printLimit, splitDelivery, type Photo } from "@/studios/delivery";
import type { printOffer } from "@/studios/offer";
import { printSelection, submitSelection } from "./print";

type Props = {
  studioName: string | null;
  gallery: {
    id: string;
    title: string;
    cover: string | null;
    proof: boolean;
    delivered: boolean;
    submitted: string[] | null;
    deadline: string | null;
    revision: number;
  };
  photos: Photo[];
  products: ReturnType<typeof printOffer>[];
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
  products,
  locale,
  studioName,
}: Props) {
  const sk = locale === "sk";
  const { id, revision, proof, submitted, delivered } = gallery;
  const confirm = useRef<HTMLDialogElement>(null);
  const [focus, setFocus] = useState(0);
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
  const chosen = submitted
    ? photos.flatMap((p, i) => (submitted.includes(p.id) ? [i] : []))
    : (changes ?? photos.flatMap((_, i) => (saved.has(String(i)) ? [i] : [])));
  function select(indexes: number[]) {
    const ordered = indexes.sort((a, b) => a - b);
    setChosen(ordered);
    setFocus(0);
    try {
      sessionStorage.setItem(storage, ordered.join(","));
    } catch {}
  }
  const [filter, setFilter] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const orderDialog = useRef<HTMLDialogElement>(null);
  const [order, setOrder] = useState<{ url: string; selection: string }>();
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
        {!proof && (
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
          disabled={!!submitted || pending}
          aria-label={
            (proof
              ? sk
                ? "Vybrať "
                : "Select "
              : sk
                ? "Obľúbená "
                : "Favourite ") + photo.name
          }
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
  const showcase = chosen.length
    ? chosen
    : [
        photos.indexOf(cover),
        ...photos.flatMap((p, i) => (p === cover ? [] : [i])),
      ];
  const featured = showcase[focus] ?? showcase[0];
  const size = formatFileSize(photos.reduce((sum, p) => sum + p.size, 0));
  return (
    <>
      <dialog
        ref={orderDialog}
        className="gallery-order"
        aria-label={sk ? "Objednávka fotografií" : "Order prints"}
      >
        <div className="flex items-center justify-between gap-4 border-b border-gray-6 px-4 py-2 sm:px-6">
          <button
            type="button"
            onClick={() => orderDialog.current?.close()}
            className="flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-medium text-[var(--link)] hover:underline"
          >
            <ChevronLeftIcon className="size-5" aria-hidden />
            {sk ? "Späť do galérie" : "Back to gallery"}
          </button>
          <strong className="studio-title truncate text-lg sm:text-xl">
            {order && (studioName || gallery.title)}
          </strong>
        </div>
        {order && (
          <iframe
            title={sk ? "Objednávka fotografií" : "Order prints"}
            src={
              order.url +
              (order.url.includes("?") ? "&" : "?") +
              "gallery=" +
              id
            }
            referrerPolicy="no-referrer"
            className="min-h-0 w-full flex-1 border-0"
          />
        )}
      </dialog>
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
            {proof
              ? sk
                ? "Zábery na výber"
                : "Proofs"
              : delivered
                ? sk
                  ? "Upravené zábery"
                  : "Edited shots"
                : sk
                  ? "Zábery"
                  : "Photos"}{" "}
            · {photos.length}
            {!proof && " · " + size}
          </p>
          {!proof && (
            <DraftTransfer
              sk={sk}
              target={{ kind: "favourites", galleryId: id, revision }}
              value={chosen}
              load={select}
            />
          )}
          {gallery.deadline && (
            <p className="mt-1 text-sm text-gray-11">{gallery.deadline}</p>
          )}
          {proof ? (
            submitted ? (
              <div
                role="status"
                className="mt-5 rounded-2xl bg-[var(--tint)] p-5"
              >
                <h2 className="studio-title">
                  {sk ? "Výber odoslaný" : "Selection sent"} · {chosen.length}
                </h2>
                <p className="mt-2">
                  {sk
                    ? "Fotograf spracuje označené zábery. Keď budú hotové, nájdete ich na tomto odkaze."
                    : "Your photographer will edit the selected shots. Come back to this link when they’re ready."}
                </p>
              </div>
            ) : (
              <div className="mt-5">
                <h2 className="studio-title">
                  {sk
                    ? "Ktoré zábery si necháte?"
                    : "Which shots would you like to keep?"}
                </h2>
                <p className="mt-2 text-gray-11">
                  {sk
                    ? "Srdiečkom označte zábery, ktoré má fotograf upraviť. Teraz vidíte zmenšené náhľady s vodoznakom. Hotové zábery nájdete na tomto odkaze."
                    : "Tap the hearts to choose shots for editing. These are small, watermarked previews. Your finished shots will appear here."}
                </p>
                <a href="#photos" className="btn btn-main mt-4">
                  {sk ? "Vybrať zábery" : "Choose shots"}
                </a>
              </div>
            )
          ) : (
            <>
              <div className="mt-5 flex flex-wrap gap-2">
                {!!products.length && (
                  <a href="#prints" className="btn btn-main">
                    {chosen.length
                      ? sk
                        ? "Vytlačiť výber"
                        : "Print favourites"
                      : sk
                        ? "Pozrieť možnosti tlače"
                        : "Explore prints"}
                  </a>
                )}
                {parts.map((part, i) => (
                  <a
                    key={i}
                    className={
                      i || products.length ? "btn btn-quiet" : "btn btn-main"
                    }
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
                {!delivered &&
                  (sk
                    ? "Zábery si môžete stiahnuť bezplatne."
                    : "You can download these shots for free.")}
                {parts.length > 1 &&
                  (sk
                    ? " Stiahnite každú časť zvlášť. Pri prerušení zopakujte iba danú časť."
                    : " Save each part separately. If a download stops, retry just that part.")}
              </p>
              <a
                href="#photos"
                className="mt-3 mr-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--link)] hover:underline"
              >
                {sk ? "Prejsť na zábery" : "View shots"} ↓
              </a>
              {order && (
                <button
                  type="button"
                  className="btn btn-quiet mt-3"
                  onClick={() => orderDialog.current?.showModal()}
                >
                  {sk ? "Späť k objednávke" : "Resume order"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {!!products.length && (
        <section
          id="prints"
          className="mt-10 scroll-mt-5 border-t border-gray-6 pt-7 sm:mt-12"
          aria-labelledby="print-title"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="print-title"
                className="studio-title !text-2xl sm:!text-3xl"
              >
                {sk
                  ? "Do albumu alebo na stenu?"
                  : "For the album or the wall?"}
              </h2>
              <p className="mt-2 text-sm text-gray-11">
                {sk
                  ? "Označte zábery srdiečkom a vyskúšajte si ich v tlači. Rozmer aj orez doladíte pred objednaním."
                  : "Heart your favourite shots to try them in print. Fine-tune the size and crop before ordering."}
              </p>
            </div>
            {showcase.length > 1 && (
              <div className="flex items-center gap-2 rounded-full bg-[var(--tint)] text-[var(--link)]">
                <button
                  type="button"
                  className="grid size-11 place-items-center"
                  aria-label={
                    sk ? "Predošlý záber na tlač" : "Previous print preview"
                  }
                  onClick={() =>
                    setFocus((focus + showcase.length - 1) % showcase.length)
                  }
                >
                  <ChevronLeftIcon className="size-5" />
                </button>
                <span className="text-sm tabular-nums" aria-live="polite">
                  {focus + 1} / {showcase.length}
                </span>
                <button
                  type="button"
                  className="grid size-11 place-items-center"
                  aria-label={sk ? "Ďalší záber na tlač" : "Next print preview"}
                  onClick={() => setFocus((focus + 1) % showcase.length)}
                >
                  <ChevronRightIcon className="size-5" />
                </button>
              </div>
            )}
          </div>
          <div
            className={
              products.length > 1
                ? "grid snap-x snap-mandatory auto-cols-[86%] grid-flow-col gap-4 overflow-x-auto pb-2 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-3 sm:overflow-visible"
                : "grid sm:max-w-sm"
            }
          >
            {products.map((product) => {
              const paper = product.kind === "prints";
              const one = !paper && product.min === 1;
              const count = one ? 1 : selected.length;
              const indexes = one ? String(featured) : only;
              const limit = printLimit(count, product);
              const price =
                product.cents &&
                new Intl.NumberFormat(locale, {
                  style: "currency",
                  currency: "EUR",
                }).format((product.cents * count) / 100);
              const caption = paper
                ? sk
                  ? "Na listovanie pri káve"
                  : "For slow mornings with the album"
                : product.kind === "canvas"
                  ? sk
                    ? "Dominanta obývačky"
                    : "A centrepiece for the living room"
                  : sk
                    ? "Na poličku či pracovný stôl"
                    : "For the shelf or your desk";
              return (
                <article
                  key={product.id}
                  className="flex min-w-0 snap-start flex-col"
                >
                  <div
                    aria-hidden
                    className={"product-scene scene-" + product.kind}
                  >
                    <div
                      className="product-piece"
                      style={{ aspectRatio: product.ratio }}
                    >
                      {paper &&
                        count > 1 &&
                        [1, 2]
                          .slice(0, count - 1)
                          .map((offset) => (
                            <Image
                              key={offset}
                              unoptimized
                              src={
                                url(
                                  photos[
                                    showcase[(focus + offset) % showcase.length]
                                  ],
                                ) + "&preview"
                              }
                              alt=""
                              width={400}
                              height={300}
                              className="extra-print"
                            />
                          ))}
                      <Image
                        unoptimized
                        src={url(photos[featured]) + "&preview"}
                        alt=""
                        width={540}
                        height={360}
                        className="front-print"
                      />
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col pt-3 pb-2">
                    <h3 className="studio-title text-xl">{product.name}</h3>
                    <p className="mb-2 mt-1 text-sm text-gray-11">{caption}</p>
                    <div className="mt-auto flex flex-wrap items-baseline justify-between gap-1 pb-3 text-sm">
                      <span>
                        {product.dimensions} · {count}{" "}
                        {sk ? "ks" : count === 1 ? "print" : "prints"}
                      </span>
                      {price && <strong className="text-base">{price}</strong>}
                    </div>
                    {limit ? (
                      <a
                        href="#photos"
                        onClick={() => setFilter(false)}
                        className="btn btn-quiet"
                      >
                        {limitLabel(sk, limit.min, limit.max)}
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={pending}
                        className="btn btn-main w-full"
                        onClick={() =>
                          start(async () => {
                            setFailed(false);
                            const selection =
                              product.id + ":" + (indexes ?? "all");
                            if (order?.selection !== selection) {
                              const result = await printSelection(
                                id,
                                revision,
                                indexes,
                                product.id,
                                product.updated,
                                product.index,
                              ).catch(() => undefined);
                              if (!result) {
                                setFailed(true);
                                return;
                              }
                              setOrder({ url: result, selection });
                            }
                            orderDialog.current?.showModal();
                          })
                        }
                      >
                        {pending
                          ? sk
                            ? "Pripravujem…"
                            : "Preparing…"
                          : paper
                            ? sk
                              ? chosen.length
                                ? "Vytlačiť výber"
                                : "Vytlačiť všetky zábery"
                              : chosen.length
                                ? "Print favourites"
                                : "Print all shots"
                            : product.kind === "canvas"
                              ? sk
                                ? "Vytvoriť fotoplátno"
                                : "Create a canvas"
                              : sk
                                ? "Vytvoriť fotopanel"
                                : "Create a photo panel"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {failed && (
            <p role="alert" className="mt-2 text-red-11">
              {sk
                ? "Objednávku sa nepodarilo otvoriť. Obnovte galériu a skúste znova."
                : "Unable to start your order. Refresh the gallery and try again."}
            </p>
          )}
        </section>
      )}
      {proof && !submitted && (
        <dialog
          ref={confirm}
          aria-labelledby="confirm-title"
          className="m-auto w-[94vw] max-w-lg rounded-2xl bg-gray-1 p-6 text-gray-12 backdrop:bg-black/60"
        >
          <h2 id="confirm-title" className="studio-title">
            {sk ? "Odoslať výber fotografovi?" : "Send your selection?"}
          </h2>
          <p className="mt-2 text-gray-11">
            {sk
              ? "Tento výber platí pre všetkých s odkazom. Po odoslaní ho už nezmeníte."
              : "Once sent, this selection is final for everyone using this link."}
          </p>
          <ul className="mt-4 grid max-h-[45vh] grid-cols-3 gap-3 overflow-y-auto">
            {chosen.map((i) => (
              <li key={i}>
                <Image
                  alt=""
                  width={160}
                  height={120}
                  className="aspect-[4/3] rounded-lg object-cover"
                  unoptimized
                  src={url(photos[i]) + "&preview"}
                />
                <p className="truncate text-xs">{photos[i].name}</p>
              </li>
            ))}
          </ul>
          {failed && (
            <p role="alert">
              {sk
                ? "Výber sa nepodarilo odoslať. Obnovte stránku."
                : "Unable to send. Please reload."}
            </p>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              disabled={pending}
              className="btn btn-quiet"
              onClick={() => confirm.current?.close()}
            >
              {sk ? "Späť" : "Back"}
            </button>
            <button
              type="button"
              disabled={pending || !only}
              className="btn btn-main"
              onClick={() =>
                start(async () => {
                  if (
                    only &&
                    (await submitSelection(id, revision, only).catch(
                      () => false,
                    ))
                  )
                    window.location.reload();
                  else setFailed(true);
                })
              }
            >
              {sk ? "Odoslať" : "Send"} · {chosen.length}
            </button>
          </div>
        </dialog>
      )}
      <div
        id="photos"
        tabIndex={-1}
        className="sticky top-0 z-[1] mt-6 mb-4 md:mt-10 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-gray-6 bg-gray-1 py-2 sm:gap-x-4"
      >
        <h2 className="!text-base sm:!text-xl" aria-live="polite">
          {proof
            ? sk
              ? "Vybrané zábery"
              : "Selected shots"
            : sk
              ? "Obľúbené"
              : "Favourites"}{" "}
          · {chosen.length}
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
                  ? proof
                    ? "Iba vybrané"
                    : "Iba obľúbené"
                  : proof
                    ? "Selected only"
                    : "Only favourites"}
            </button>
            {!submitted && (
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
            )}
            {proof && !submitted && (
              <button
                type="button"
                className="btn btn-main"
                onClick={() => {
                  setFailed(false);
                  confirm.current?.showModal();
                }}
              >
                {sk ? "Odoslať výber" : "Send selection"}
              </button>
            )}
            {!!products.length && (
              <a href="#prints" className="btn btn-main">
                {sk ? "Vytlačiť výber" : "Print favourites"}
              </a>
            )}
          </>
        )}
        <a
          href="#delivery"
          className="ml-auto grid size-11 shrink-0 place-items-center rounded-full text-blue-11 hover:bg-[var(--tint)]"
          aria-label={sk ? "Späť hore" : "Back to top"}
          title={sk ? "Späť hore" : "Back to top"}
        >
          <ArrowUpIcon className="size-5 shrink-0" aria-hidden />
        </a>
      </div>
      <ul
        className={
          "grid grid-cols-2 gap-3 md:gap-5 " +
          (visible.length > 2 ? "sm:grid-cols-3 lg:grid-cols-4" : "")
        }
      >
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
