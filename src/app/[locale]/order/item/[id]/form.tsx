"use client";

import { ScissorsIcon } from "@heroicons/react/24/outline";
import { FieldLabel } from "@/components/field-label";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Alert } from "@/components/shop/alert";
import { Copies } from "@/components/shop/copies";
import { sizeLabel, toSize } from "@/components/shop/print";
import {
  PrintEditor,
  type EditorPhoto,
  type Panel,
} from "@/components/shop/print-editor";
import type { OrderItemFilePayload, OrderItemPayload } from "@/db/validation";
import {
  saveCartItemConfigurationAction,
  saveCartItemSizeAction,
  saveCropAction,
  savePiecesAction,
  switchProductAction,
} from "@/hooks/useCart/actions";
import type { EditorView, PrintOptions } from "@/hooks/useCart/editor";
import useCart from "@/hooks/useCart/useCart";
import type { Locales } from "@/i18n/locales";
import { percentage } from "@/shop/copy";
import { getPathname } from "@/i18n/routing";
import { leaveTo } from "@/lib/loading";
import {
  formatFileSize,
  MAX_FILE_SIZE,
  MAX_UNAUTHENTICATED_FILE_SIZE,
  SUPPORTED_FILE_TYPES,
  UNSUPPORTED_PREVIEW_EXTENSIONS,
} from "@/utils/file";
import { photoFit, sharperSize } from "@/utils/photo-fit";
import Example from "./files/example";
import { LiveCart } from "../../shared-cart";
import Phone from "./files/phone";
import PhotoCheck from "./files/photo-check";
import { useUploads } from "./files/use-uploads";
import { BatchCopies, SharperSize } from "./changes";
import MixSizes from "./mixSizes";
import Options, { isRare } from "./options";
import { Instructions, Note } from "./instructions";
import { afterPaint, orderTiming } from "@/shop/instructions/timing";
import { confirmSettings } from "@/hooks/useCart/instructions";

/** Bigger originals would be slow to open just for a preview. */
const PREVIEW_LIMIT = 8 * 1024 * 1024;
const SAVE_DELAY = 350;
const noSubscription = () => () => {};

function toPhoto(file: OrderItemFilePayload, localUrl?: string): EditorPhoto {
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

export default function Form({
  assisted,
  resumed,
  authenticated,
  shared,
  initial,
  products,
  others: otherItems,
}: {
  assisted: boolean;
  resumed?: boolean;
  authenticated: boolean;
  shared: boolean;
  initial: EditorView;
  products: PrintOptions[];
  /** The bag holds this item among others, or the customer opened it from the bag. */
  others: boolean;
}) {
  const t = useTranslations("OrderItem");
  const help = useTranslations("Instructions");
  const [guided, setGuided] = useState(
    assisted && !initial.item.files.items.length && !initial.item.comment,
  );
  const [panel, setPanel] = useState<Panel>("settings");
  const [editingNote, setEditingNote] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [changed, setChanged] = useState(false);
  const phone = useTranslations("Phone");
  const print = useTranslations("Print");
  const order = useTranslations("Order");
  const check = useTranslations("PhotoCheck");
  const locale = useLocale() as Locales;
  const format = useFormatter();
  const money = (cents: number) =>
    format.number(cents / 100, { style: "currency", currency: "EUR" });

  const { view, save, sync, saving, failed } = useCart(initial);
  const { item, cents, error, each } = view;
  const { id, productId, files, pendingUploads } = item;
  const product = products.find((entry) => entry.id === productId)!;
  const perPhoto = product.files.piecePerFile !== false;
  const sizes = product.size.options;
  const [cutoff, setCutoff] = useState(0);
  useEffect(() => {
    if (!(view.share?.joined || authenticated) || !pendingUploads.length)
      return;
    const interval = setInterval(() => setCutoff(Date.now() - 120000), 5000);
    return () => clearInterval(interval);
  }, [pendingUploads, view.share?.joined, authenticated]);
  const known =
    (view.share && view.stored) ||
    files.items.length > 0 ||
    pendingUploads.length > 0;

  // The bag gets the item with its first photo. Until then the size waits here.
  const [early, setEarly] = useState(() =>
    known || initial.item.size
      ? undefined
      : (sizes.find((option) => option.common) ?? sizes[0]).dimensions,
  );
  const dimensions = item.size?.dimensions ?? early;
  const pickSize = async (next: number[]) =>
    save(
      saveCartItemSizeAction(
        id,
        productId,
        {
          dimensions: [next[0], next[1]],
        },
        view.cartId,
      ),
    );
  // The first photo can also come from a phone, so this watches the item.
  const settle = useEffectEvent(async () => {
    if (early && (await pickSize(early))) setEarly(undefined);
  });
  const unsized = known && !item.size;
  useEffect(() => {
    if (!unsized) return;
    const timer = setTimeout(() => void settle());
    return () => clearTimeout(timer);
  }, [unsized]);

  const maxSize = authenticated ? MAX_FILE_SIZE : MAX_UNAUTHENTICATED_FILE_SIZE;
  const { uploads, refused, dismiss, urls, add, remove, again } = useUploads({
    view,
    save,
    maxSize,
    limit: product.files.max,
  });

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
  const busy =
    saving || editingNote || confirming || waiting || pendingUploads.length > 0;

  const [switched, setSwitched] = useState(false);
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

  const printSize = perPhoto ? dimensions : undefined;
  const photos = files.items.map((file) => {
    const key = [file.id, productId, printSize].join("-");
    const fit = printSize && photoFit(file.metadata, printSize);
    return {
      file,
      key,
      fit: fit && kept.includes(key) ? { ...fit, soft: false } : fit,
      photo: {
        ...toPhoto(file, urls[file.id]),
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

  const hasSelection = !!(files.items.length || pendingUploads.length);
  const open = guided && hasSelection;
  const [timing] = useState(() => orderTiming(locale));
  const originals = files.items.length + pendingUploads.length;
  useEffect(() => {
    timing.ready(originals, !!pendingUploads.length, open);
    if (fallback) return afterPaint(() => timing.visible("fallback"));
  }, [timing, originals, pendingUploads.length, open, fallback]);
  const thumbnails = [
    ...photos.map(({ photo }) => photo),
    ...pendingUploads.map((f) => ({ ...f, src: urls[f.id] })),
  ];
  const strip = item.uploadOrder
    ? item.uploadOrder
        .slice(0, 4)
        .flatMap((id) => thumbnails.find((photo) => photo.id === id) ?? [])
    : thumbnails;
  const manual = (failed = false) => {
    setFallback(failed);
    setGuided(false);
    window.scrollTo(0, 0);
  };
  async function review() {
    if (item.needsConfirmation && cents !== null) {
      setConfirming(true);
      try {
        await confirmSettings(id, view.saved, cents);
      } catch {
        setChanged(true);
        setConfirming(false);
        return;
      }
    }
    proceed();
  }
  function proceed() {
    timing.finish(fallback);
    leaveTo(bag);
  }

  const count = perPhoto
    ? files.items.reduce(
        (sum, file) => sum + (file.pieces ?? files.pieces ?? 1),
        0,
      )
    : (files.pieces ?? 1);
  const bag = getPathname({
    locale,
    href: { pathname: "/order", query: { bag: 1 } },
  });
  const redirect = getPathname({
    locale,
    href: {
      pathname: "/order/item/[id]",
      params: { id },
      query: { productId },
    },
  });
  const others = sizes.filter(
    (option) => option.dimensions.join() !== item.size?.dimensions.join(),
  );
  const moving = (node: ReactNode) => ({ failed: false, node });
  const arriving = pendingUploads.map(({ id: fileId, name, started }) => {
    const upload = uploads[fileId];
    if (
      !upload &&
      (view.share?.joined || authenticated) &&
      started &&
      started > cutoff
    )
      return moving(
        <p key={fileId} className="truncate text-sm">
          {name} · {phone("uploading")}
        </p>,
      );
    const reason = upload ? upload.error : "interrupted";
    if (!reason)
      return moving(
        <div key={fileId} className="flex flex-col gap-1.5">
          <p className="truncate text-sm font-medium">{name}</p>
          <span
            role="progressbar"
            aria-label={name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={upload!.progress}
            className="h-1.5 overflow-hidden rounded-full bg-[var(--line)]"
          >
            <span
              className="block h-full origin-left bg-[var(--link)] transition-transform"
              style={{ transform: `scaleX(${upload!.progress / 100})` }}
            />
          </span>
        </div>,
      );
    return {
      failed: true,
      node: (
        <div key={fileId}>
          <Alert>
            <strong className="break-all">{name}</strong>
            <p>{t(`uploadErrors.${reason}`)}</p>
          </Alert>
          <div className="flex gap-5 px-4">
            {reason !== "interrupted" && (
              <button
                type="button"
                className="text-link"
                onClick={() => again(fileId)}
              >
                {t("retry")}
              </button>
            )}
            <button
              type="button"
              className="text-link !text-[var(--muted)]"
              onClick={() => void remove(fileId)}
            >
              {order("remove")}
            </button>
          </div>
        </div>
      ),
    };
  });
  // A note already written stays in sight. Adding one is a rare wish.
  const pinned = hasSelection && (fallback || !!item.comment);
  const note = (
    <Note view={view} sync={sync} fallback={fallback} busy={setEditingNote} />
  );
  const otherDevice = !resumed && (
    <Phone
      view={view}
      sync={sync}
      shared={shared}
      dimensions={dimensions}
      authenticated={authenticated}
      disabled={busy}
      redirect={getPathname({ locale, href: "/order" })}
    />
  );
  const options = {
    options: product.configuration,
    values: item.configuration,
    onChange: (value: OrderItemPayload["configuration"][number]) =>
      void save(
        saveCartItemConfigurationAction(id, productId, value, view.cartId),
      ),
  };
  const chip = (list: typeof photos, label: string, kind?: typeof filter) =>
    list.length > 0 && (
      <button
        type="button"
        aria-pressed={visible === list}
        onClick={() => setFilter(kind)}
        className="btn btn-quiet px-3 text-sm aria-pressed:bg-[var(--tint)] aria-pressed:shadow-[inset_0_0_0_2px_var(--link)]"
      >
        {label} ({list.length})
      </button>
    );
  // Only worth offering for many photos, and when it leaves some of them out.
  const filterable =
    visible !== photos ||
    (photos.length > 6 &&
      [soft, cropped].some(
        ({ length }) => length > 0 && length < photos.length,
      ));

  return (
    <>
      <LiveCart
        saved={view.saved}
        item={id}
        sync={sync}
        shared={shared}
        expires={view.share?.expires}
        authenticated={authenticated}
      />
      <PrintEditor
        title={print("settings")}
        panel={panel}
        onPanel={setPanel}
        back={
          otherItems
            ? { to: { pathname: "/order", query: { bag: 1 } }, place: "bag" }
            : { to: "/", place: "home" }
        }
        preparing={!hasSelection && saving}
        instructions={
          open &&
          ((add, edit) => (
            <Instructions
              add={add}
              onEdit={edit}
              timing={timing}
              view={view}
              sync={sync}
              photos={strip}
              product={product}
              manual={manual}
              onApplied={proceed}
              errors={pendingUploads.some(
                (f) => !!uploads[f.id]?.error || !uploads[f.id],
              )}
            />
          ))
        }
        notes={
          (pinned || changed || shared || view.share?.joined) && (
            <>
              {(shared || view.share?.joined) && otherDevice}
              {pinned && note}
              {changed && (
                <p role="alert">
                  {help("changed")}{" "}
                  <a href={redirect} className="text-link">
                    {t("reload")}
                  </a>
                </p>
              )}
            </>
          )
        }
        more={
          hasSelection && (
            <>
              {perPhoto &&
                files.items.length > 0 &&
                item.size &&
                others.length > 0 && (
                  <MixSizes
                    view={view}
                    sizes={others}
                    bag={bag}
                    disabled={busy || !!error || failed}
                  />
                )}
              {!pinned && note}
              {product.configuration.some(isRare) && (
                <Options key={productId} rare {...options} />
              )}
              {assisted && !fallback && !editingNote && (
                <button
                  type="button"
                  className="text-link"
                  disabled={saving || waiting}
                  onClick={() => {
                    setGuided(true);
                    window.scrollTo(0, 0);
                  }}
                >
                  {help("startAgain")}
                </button>
              )}
            </>
          )
        }
        hint={print("limits", { size: formatFileSize(maxSize) })}
        photos={photos.map(({ photo }) => photo)}
        visible={visible.map(({ photo }) => photo)}
        arriving={pendingUploads.map((pending) => ({
          ...pending,
          src: uploads[pending.id]?.error ? undefined : urls[pending.id],
        }))}
        accept={SUPPORTED_FILE_TYPES.join(",")}
        onAdd={(selected) => {
          if (!hasSelection) setPanel("settings");
          if (!hasSelection && assisted && !item.comment) {
            setGuided(true);
            setFallback(false);
          }
          timing.select(originals + selected.length);
          void add(selected);
        }}
        onRemove={(fileId) => void remove(fileId)}
        onPhotoCopies={
          perPhoto
            ? (fileId, value) => changeCopies(fileId, value, fileId)
            : undefined
        }
        photoDetails={(fileId, picture) => {
          const entry = photos.find(({ file }) => file.id === fileId);
          if (!entry) return picture;
          const { file, fit, key } = entry;
          const smaller =
            fit?.soft &&
            printSize &&
            sharperSize(file.metadata, printSize, sizes);
          return (
            <PhotoCheck
              key={key}
              picture={picture}
              file={file}
              fit={fit}
              dimensions={printSize}
              smaller={
                smaller ? (
                  <SharperSize
                    label={
                      sizeLabel(toSize(smaller.dimensions), locale) + " cm"
                    }
                    bag={bag}
                    count={file.pieces ?? files.pieces ?? 1}
                    request={{
                      saved: view.saved,
                      id,
                      photos: [file.id],
                      mode: "move",
                      size: {
                        dimensions: [
                          smaller.dimensions[0],
                          smaller.dimensions[1],
                        ],
                      },
                    }}
                  />
                ) : undefined
              }
              onKeep={() => keepSize(key)}
              onCrop={(position) =>
                save(
                  saveCropAction(
                    id,
                    productId,
                    view.cartId,
                    view.saved,
                    file.id,
                    position,
                  ),
                )
              }
            />
          );
        }}
        photoAction={({ id, crop }, image) =>
          printSize && (
            <Example
              key={id}
              photo={image}
              crop={crop}
              dimensions={printSize}
            />
          )
        }
        addExtra={otherDevice}
        filters={
          <>
            {cropped.length > 0 && (
              <p className="flex max-w-prose gap-2.5 rounded-[0.875rem] bg-[var(--tint)] px-4 py-3 text-sm">
                <ScissorsIcon
                  aria-hidden
                  className="mt-0.5 size-5 shrink-0 text-[var(--link)]"
                />
                {check("cropNote", { count: cropped.length })}
              </p>
            )}
            {filterable && (
              <div
                role="group"
                aria-labelledby="photo-filter"
                className="flex flex-wrap items-center gap-2"
              >
                <span
                  id="photo-filter"
                  className="w-full text-sm font-semibold sm:mr-1 sm:w-auto"
                >
                  {check("filter")}
                </span>
                {chip(photos, check("all"))}
                {chip(soft, check("filterSoft"), "soft")}
                {chip(cropped, check("filterCrop"), "crop")}
              </div>
            )}
          </>
        }
        uploads={arriving.map(({ node }) => node)}
        uploadStatus={
          pendingUploads.length > 0 && (
            <>
              {arriving.some(({ failed }) => !failed) && (
                <p role="status" className="text-sm">
                  {help("upload", {
                    done: files.items.length,
                    total: originals,
                  })}
                </p>
              )}
              {arriving.map(({ failed, node }) => failed && node)}
            </>
          )
        }
        notice={
          soft.length > 0
            ? check("softPhotos", { count: soft.length })
            : undefined
        }
        problem={
          (failed || refused.length > 0) && (
            <>
              {refused.length > 0 && (
                <div className="flex flex-col items-start gap-1">
                  <strong>{t("refused")}</strong>
                  <ul>
                    {refused.map(({ id, name, reason }) => (
                      <li key={id}>
                        <span className="break-all">{name}</span>
                        {" · "}
                        {t(`uploadErrors.${reason}`)}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="min-h-11 font-semibold underline"
                    onClick={dismiss}
                  >
                    {order("close")}
                  </button>
                </div>
              )}
              {failed && (
                <p>
                  {t("saveFailed")}{" "}
                  <a className="font-semibold underline" href={redirect}>
                    {t("reload")}
                  </a>
                </p>
              )}
            </>
          )
        }
        product={
          products.length > 1 && (
            <div className="flex flex-col gap-2.5">
              <label className="flex flex-col gap-2.5">
                <span className="text-xl font-bold leading-snug">
                  <FieldLabel required>{t("product")}</FieldLabel>
                </span>
                <select
                  className="input"
                  value={productId}
                  disabled={busy}
                  onChange={async ({ target: { value } }) => {
                    if (
                      await save(
                        switchProductAction(id, productId, value, view.cartId),
                      )
                    )
                      setSwitched(true);
                  }}
                >
                  {products.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name[locale]}
                    </option>
                  ))}
                </select>
              </label>
              {switched && <p role="status">{t("checkOptions")}</p>}
            </div>
          )
        }
        sizes={sizes.map((option) => {
          const size = toSize(option.dimensions);
          const price = each[size.id];
          return {
            ...size,
            detail: price ? print("each", { price: money(price) }) : undefined,
          };
        })}
        size={dimensions ? toSize(dimensions).id : ""}
        onSize={(next) => {
          const option = sizes.find(
            (entry) => toSize(entry.dimensions).id === next,
          );
          if (!option) return;
          void pickSize(option.dimensions);
        }}
        options={<Options key={productId} {...options} />}
        photoTools={
          perPhoto &&
          files.items.length > 1 && (
            <BatchCopies
              view={view}
              sync={sync}
              bag={bag}
              disabled={busy || !!error || failed}
            />
          )
        }
        copies={
          files.items.length > 0 &&
          (!perPhoto ||
            (files.items.length === 1 && !pendingUploads.length)) && (
            <section className="flex flex-col items-start gap-2.5">
              <h2>{perPhoto ? print("copies") : t("sets")}</h2>
              {perPhoto ? (
                <Copies
                  label={print("copiesOf", { name: photos[0].photo.name })}
                  value={photos[0].photo.copies}
                  onChange={(value) =>
                    changeCopies(photos[0].file.id, value, photos[0].file.id)
                  }
                />
              ) : (
                <Copies
                  label={t("sets")}
                  value={drafts.sets ?? files.pieces ?? 1}
                  onChange={(value) => changeCopies("sets", value)}
                />
              )}
            </section>
          )
        }
        count={
          t(perPhoto ? "printCount" : "setCount", { count }) +
          (view.percent ? " · −" + percentage(view.percent, locale) : "")
        }
        price={cents === null ? undefined : money(cents)}
        priceError={
          !error || !files.items.length
            ? undefined
            : error === "photos"
              ? files.items.length < (product.files.min ?? 1)
                ? t("minPhotos", { count: product.files.min ?? 1 })
                : t("maxPhotos", { count: product.files.max ?? 0 })
              : t(`errors.${error}`)
        }
        action={
          <button
            type="button"
            className="btn btn-main shrink-0"
            disabled={busy || !!error || failed}
            onClick={review}
          >
            {item.needsConfirmation ? help("confirm") : t("continue")}
          </button>
        }
      />
    </>
  );
}
