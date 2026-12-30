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
import { removeNumberedFileAction } from "@/hooks/useCart/actions";
import type { EditorView } from "@/hooks/useCart/editor";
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
import OtherDevice from "./files/other-device";
import PhotoCheck from "./files/photo-check";
import { useUploads } from "./files/use-uploads";
import { BatchCopies, SharperSize } from "./changes";
import MixSizes from "./mixSizes";
import Options, { isRare } from "./options";
import { Instructions, Note, type Offer } from "./instructions";
import { afterPaint, orderTiming } from "@/shop/instructions/timing";
import { confirmSettings } from "@/hooks/useCart/instructions";
import type { NumberedFile } from "@/shop/request";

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

export default function Form({
  assisted,
  resumed,
  authenticated,
  initial,
  products,
  others: otherItems,
  planned,
  request,
  start,
}: {
  assisted: boolean;
  resumed: boolean;
  authenticated: boolean;
  initial: EditorView;
  products: Offer[];
  /** The bag holds this item among others, or the customer opened it from the bag. */
  others: boolean;
  /** Already part of the order as the customer described it. */
  planned: boolean;
  /** The files numbered so far. */
  request: NumberedFile[];
  /** Opens the files instead of the settings. */
  start?: boolean;
}) {
  const t = useTranslations("OrderItem");
  const help = useTranslations("Instructions");
  const [guided, setGuided] = useState(
    assisted &&
      !planned &&
      !initial.item.comment &&
      (!!initial.item.needsConfirmation || !initial.item.files.items.length),
  );
  const [home] = useState<Panel>(
    start ||
      (!initial.item.files.items.length && !initial.item.pendingUploads.length)
      ? "files"
      : "settings",
  );
  const [panel, setPanel] = useState<Panel>(home);
  const [earlier, setEarlier] = useState(planned ? [] : request);
  const [message, setMessage] = useState("");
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
    if (!authenticated || !pendingUploads.length) return;
    const interval = setInterval(() => setCutoff(Date.now() - 120000), 5000);
    return () => clearInterval(interval);
  }, [pendingUploads, authenticated]);
  const known = files.items.length > 0 || pendingUploads.length > 0;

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
  // The first photo can also come from another device, so this watches the item.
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

  // New files continue the numbering of the whole order.
  const uploadOrder =
    item.uploadOrder ??
    [...files.items, ...pendingUploads].map((file) => file.id);
  const last = Math.max(0, ...earlier.map((file) => file.number));
  const numberOf = (fileId: string) =>
    planned
      ? request.find((file) => file.id === fileId)?.number
      : last + uploadOrder.indexOf(fileId) + 1;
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

  const hasSelection = !!(files.items.length || pendingUploads.length);
  const open = guided && hasSelection;
  const [timing] = useState(() => orderTiming(locale));
  const originals = files.items.length + pendingUploads.length;
  useEffect(() => {
    timing.ready(originals, !!pendingUploads.length, open);
    if (fallback) return afterPaint(() => timing.visible("fallback"));
  }, [timing, originals, pendingUploads.length, open, fallback]);
  const incoming = pendingUploads.map((pending): EditorPhoto => {
    const upload = uploads[pending.id];
    return {
      id: pending.id,
      name: pending.name,
      number: numberOf(pending.id),
      src: upload?.error ? undefined : urls[pending.id],
      type: pending.name.split(".").pop()?.toUpperCase(),
      detail: upload && formatFileSize(upload.file.size),
      progress: upload && !upload.error ? upload.progress : undefined,
    };
  });
  const numbered = [...photos.map(({ photo }) => photo), ...incoming].sort(
    (a, b) => (a.number ?? 0) - (b.number ?? 0),
  );
  const manual = (failed = false) => {
    setFallback(failed);
    setGuided(false);
    window.scrollTo(0, 0);
  };
  async function review() {
    if (!planned && item.needsConfirmation && cents !== null) {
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
    leaveTo(planned ? list : bag);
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
  const step = (step: string) => ({
    pathname: "/order" as const,
    query: { step },
  });
  const list = getPathname({ locale, href: step("print") });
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
    if (!upload && authenticated && started && started > cutoff)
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
    <OtherDevice
      authenticated={authenticated}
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
        fresh={!known}
        sync={sync}
        resumed={resumed}
        authenticated={authenticated}
      />
      <PrintEditor
        title={print("settings")}
        panel={panel}
        onPanel={setPanel}
        home={home}
        back={otherItems ? step("print") : undefined}
        files={planned ? step("files") : undefined}
        earlier={earlier.map(({ number, ...file }) => ({
          ...toPhoto(file),
          number,
        }))}
        onRemoveEarlier={async (fileId) => {
          if (
            await save(
              removeNumberedFileAction(fileId).then((saved) => ({
                ...view,
                saved,
              })),
            )
          )
            setEarlier((all) => all.filter(({ id }) => id !== fileId));
        }}
        onContinue={() => leaveTo(list)}
        preparing={!hasSelection && saving}
        instructions={
          open &&
          ((openFiles) => (
            <Instructions
              onFiles={openFiles}
              message={message}
              setMessage={setMessage}
              timing={timing}
              view={view}
              sync={sync}
              photos={numbered}
              products={products}
              manual={manual}
              onApplied={() => leaveTo(list)}
              errors={pendingUploads.some(
                (f) => !!uploads[f.id]?.error || !uploads[f.id],
              )}
            />
          ))
        }
        notes={
          (pinned || changed) && (
            <>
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
              {assisted && !planned && !fallback && !editingNote && (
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
        arriving={incoming}
        accept={SUPPORTED_FILE_TYPES.join(",")}
        onAdd={(selected) => {
          if (!hasSelection && assisted && !planned && !item.comment) {
            setGuided(true);
            setFallback(false);
          }
          if (!hasSelection) {
            setPanel("files");
            window.history.replaceState(null, "", "#files");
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
            {t("continue")}
          </button>
        }
      />
    </>
  );
}
