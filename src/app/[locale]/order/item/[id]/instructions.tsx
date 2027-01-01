"use client";

import { FieldLabel } from "@/components/field-label";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRightIcon,
  PencilSquareIcon,
  InformationCircleIcon,
  GiftIcon,
  PhotoIcon,
  CheckIcon,
} from "@heroicons/react/24/outline";
import { AiOrb } from "@/components/shop/ai-orb";
import { FileNumber } from "@/components/shop/file-number";
import { Photo } from "@/components/shop/photo";
import { sizeLabel, toSize } from "@/components/shop/print";
import { materialOf } from "@/components/shop/print-3d";
import { PrintPreview } from "@/components/shop/print-preview";
import type { EditorPhoto } from "@/components/shop/print-editor";
import type { EditorView, PrintOptions } from "@/shop/cart/editor";
import { suggest, saveNote, type Suggestion } from "@/shop/cart/instructions";
import { ask } from "@/shop/instructions/ask";
import { isPrivate } from "@/shop/instructions/check";
import { afterPaint, type orderTiming } from "@/shop/instructions/timing";
import type { OrderPlan, Interpretation } from "@/shop/instructions/plan";
import { Ideas } from "../../ideas";

type Props = { view: EditorView; sync: (next: EditorView) => void };
type Answer = { decision: Interpretation; selection: string };
export type Offer = PrintOptions & { price?: string };

/** The rest wait behind "+3", which opens them all. */
const SHOWN = 8;

export function Instructions({
  view,
  sync,
  manual,
  onApplied,
  timing,
  photos,
  onFiles,
  products,
  settling,
  errors,
  message,
  setMessage,
}: Props & {
  timing: ReturnType<typeof orderTiming>;
  /** Only after a request that couldn't be read. */
  manual: (fallback?: boolean) => void;
  onApplied: () => void;
  photos: EditorPhoto[];
  onFiles: () => void;
  products: Offer[];
  /** Uploads or changes are still being saved. */
  settling: boolean;
  errors: boolean;
  /** Kept by the page, so a look at the files loses nothing. */
  message: string;
  setMessage: (text: string) => void;
}) {
  const t = useTranslations("Instructions");
  const locale = useLocale() as "en" | "sk";
  const { item } = view;
  const { files, pendingUploads } = item;
  const ids = item.uploadOrder ?? files.items.map((f) => f.id);
  const key = ids.join();
  const [example, setExample] = useState<{ draft: string; text: string }>();
  const [pending, setPending] = useState(false);
  const [answer, setAnswer] = useState<Answer>();
  const [reason, setReason] = useState<
    | "private"
    | "quantity"
    | "clarify"
    | "unsupported"
    | "failed"
    | "inputChanged"
    | "changed"
  >();
  const [offers, setOffers] =
    useState<{ plan: OrderPlan; price: Suggestion }[]>();
  const [applying, setApplying] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const stale = !!answer && answer.selection !== key;
  const ready = !!answer && !stale && !settling;
  const result =
    stale || reason === "inputChanged" || reason === "changed"
      ? "stale"
      : offers
        ? "idea"
        : reason === "quantity" || reason === "clarify"
          ? "clarification"
          : reason === "unsupported"
            ? "unavailable"
            : reason === "failed"
              ? "save_error"
              : undefined;
  useEffect(() => {
    if (result) return afterPaint(() => timing.visible(result));
  }, [result, timing]);

  function edit(why?: typeof reason) {
    setAnswer(undefined);
    setOffers(undefined);
    setApplying(false);
    setReason(why);
    requestAnimationFrame(() => field.current?.focus());
  }
  const about = (order: OrderPlan) => ({
    draft: item.id,
    saved: view.saved,
    text: message,
    order,
  });
  // Runs once everything is uploaded. A clear request goes straight to the
  // items, where the customer checks it. Ideas are shown to choose from.
  const settle = useEffectEvent(async (signal: AbortSignal) => {
    if (!answer) return;
    const { kind, choices } = answer.decision;
    const start = performance.now();
    try {
      if (kind === "direct") {
        const done = await suggest(about(choices[0]), true);
        if (signal.aborted) return;
        if ("error" in done) return edit(done.error);
        timing.quote(start);
        timing.visible("offer");
        timing.apply();
        return onApplied();
      }
      const valid = [];
      for (const plan of choices) {
        const price = await suggest(about(plan));
        if (signal.aborted) return;
        if ("error" in price) {
          if (price.error === "changed") return edit("changed");
        } else valid.push({ plan, price });
      }
      if (!valid.length) return edit("unsupported");
      timing.quote(start);
      setOffers(valid);
    } catch {
      if (!signal.aborted) edit("changed");
    }
  });
  useEffect(() => {
    if (!ready) return;
    const stop = new AbortController();
    const timer = setTimeout(() => void settle(stop.signal));
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [ready]);

  async function submit() {
    if (!message.trim() || pending) return;
    if (isPrivate(message)) return setReason("private");
    const { signal } = (controller.current = new AbortController());
    timing.submit();
    setPending(true);
    setReason(undefined);
    const decision = await ask(
      { cart: view.cartId, item: item.id, ids, text: message, locale },
      signal,
    );
    if (signal.aborted) return;
    timing.endpoint();
    if (decision === "changed") {
      setReason("inputChanged");
    } else if (!decision) {
      const previous = item.comment ?? "";
      const text =
        previous && previous !== message ? previous + "\n" + message : message;
      try {
        const updated = await saveNote(view.cartId, item.id, previous, text);
        if (!signal.aborted) {
          sync(updated);
          manual(true);
        }
      } catch {
        if (!signal.aborted) setReason("failed");
      }
    } else if (decision.kind === "quantity" || decision.kind === "clarify") {
      setReason(decision.kind);
      field.current?.focus();
    } else if (decision.kind === "unavailable") {
      setReason("unsupported");
    } else {
      setAnswer({ decision, selection: key });
    }
    setPending(false);
  }
  async function pick({ plan, price }: { plan: OrderPlan; price: Suggestion }) {
    if (stale || applying) return;
    setApplying(true);
    try {
      const done = await suggest(about(plan), { token: price.token });
      if ("error" in done) return edit("changed");
      timing.apply();
      onApplied();
    } catch {
      edit("changed");
    }
  }
  const original = files.items[0]?.metadata;
  const product = products.find((p) => p.id === item.productId) ?? products[0];
  const sizes = product.size.options;
  const size = sizeLabel(
    toSize((sizes.find((s) => s.common) ?? sizes[0]).dimensions),
    locale,
  );
  const wall =
    ids.length === 1 &&
    Number(original?.width) >= 2400 &&
    Number(original?.width) > Number(original?.height);
  const draft = example?.draft ?? message;
  const examples: { label: string; text: string; icon?: typeof PhotoIcon }[] = [
    ...(ids.length > 1
      ? [t("one"), t("two")].map((text) => ({ label: text, text }))
      : [
          {
            label: size + " cm",
            text: draft.trim() ? size + " cm" : t("oneSize", { size }),
          },
          { label: t("copies"), text: t("copies") },
        ]),
    wall
      ? { label: t("wall"), text: t("wallRequest"), icon: PhotoIcon }
      : { label: t("gift"), text: t("giftRequest"), icon: GiftIcon },
  ];
  function choose(text: string) {
    if (text === example?.text) {
      setMessage(draft);
      setExample(undefined);
    } else {
      const value =
        draft && !/\s$/.test(draft) ? draft + " " + text : draft + text;
      if (value.length > 1000) return;
      setMessage(value);
      setExample({ draft, text });
    }
    setReason(undefined);
    field.current?.focus();
  }
  // What is really happening, in order. Uploads only count when they hold
  // the answer up.
  const phases = (["read", "photos", "price"] as const).filter(
    (name) => name !== "photos" || pendingUploads.length > 0,
  );
  const phase = pending ? "read" : pendingUploads.length ? "photos" : "price";
  const progress = (
    <div role="status">
      <ol className="grid gap-1.5">
        {phases.map((name, i) => {
          const done = i < phases.indexOf(phase);
          return (
            <li
              key={name}
              aria-hidden={name !== phase || undefined}
              className={`flex items-center gap-2 ${name === phase ? "font-semibold" : "text-[var(--muted)]"}`}
            >
              <span className="grid size-5 shrink-0 place-items-center">
                {done ? (
                  <CheckIcon className="size-5 text-[var(--link)]" />
                ) : (
                  <span
                    className={`size-2 rounded-full ${name === phase ? "bg-[var(--link)] motion-safe:animate-pulse" : "bg-[var(--edge)]"}`}
                  />
                )}
              </span>
              {t(`phase.${name}`)}
            </li>
          );
        })}
      </ol>
    </div>
  );
  const rest = photos.length - SHOWN;
  const numbered = (
    <div className="grid gap-3">
      <ul className="grid grid-cols-4 gap-2 md:grid-cols-2 md:gap-3">
        {photos.slice(0, SHOWN).map((photo, i) => (
          <li
            key={photo.id}
            className="relative aspect-square min-w-0 overflow-hidden rounded-xl bg-[var(--surface)] md:aspect-[4/3]"
          >
            {photo.thumb || photo.src ? (
              <Photo
                src={(photo.thumb || photo.src)!}
                alt={photo.name}
                imageClassName="object-contain"
                sizes="240px"
                className="size-full"
              />
            ) : (
              <span className="grid size-full place-items-center p-1 pt-8 text-center text-xs font-semibold">
                {photo.type}
              </span>
            )}
            {rest > 0 && i === SHOWN - 1 ? (
              <button
                type="button"
                aria-label={t("allFiles")}
                onClick={onFiles}
                className="absolute inset-0 grid place-items-center bg-black/50 text-xl font-bold text-white"
              >
                +{rest + 1}
              </button>
            ) : (
              photo.number && (
                <FileNumber className="absolute left-1.5 top-1.5">
                  {photo.number}
                </FileNumber>
              )
            )}
          </li>
        ))}
      </ul>
      {pendingUploads.length > 0 && (
        <>
          <p className="text-sm">
            {t("upload", { done: files.items.length, total: ids.length })}
          </p>
          <progress
            aria-label={t("upload", {
              done: files.items.length,
              total: ids.length,
            })}
            className="h-1 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[var(--line)] [&::-webkit-progress-value]:bg-[var(--link)] [&::-moz-progress-bar]:bg-[var(--link)]"
            value={files.items.length}
            max={ids.length}
          />
        </>
      )}
      {errors && (
        <button
          type="button"
          className="text-link justify-self-start"
          onClick={onFiles}
        >
          {t("failedUploads")}
        </button>
      )}
    </div>
  );
  const idea = answer?.decision.kind === "idea";
  return (
    <section className="grid w-full items-start gap-5 md:grid-cols-[5fr_4fr] md:gap-x-12">
      <div className="md:col-span-2">
        <h2>{t(answer ? (idea ? "idea" : "details") : "title")}</h2>
        {!answer && <p className="mt-1 text-[var(--muted)]">{t("numbers")}</p>}
      </div>
      <div className="md:order-2">{numbered}</div>
      <div className="grid min-w-0 gap-2">
        {!answer ? (
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label htmlFor="print-request" className="text-sm font-semibold">
              <FieldLabel required>{t("request")}</FieldLabel>
            </label>
            <div className="relative overflow-hidden rounded-[1.25rem] border border-[var(--edge)] bg-[var(--page)] shadow-sm focus-within:border-[var(--link)] focus-within:ring-2 focus-within:ring-[var(--link)]">
              {!pending && (
                <AiOrb
                  state={message.trim() ? "ready" : "idle"}
                  className="!absolute right-4 top-4"
                />
              )}
              <textarea
                ref={field}
                id="print-request"
                aria-required
                rows={3}
                aria-describedby="order-privacy"
                className="block max-h-60 min-h-24 w-full resize-none bg-transparent pl-4 pr-14 pt-4 text-lg leading-snug outline-none [field-sizing:content] placeholder:text-[var(--muted)]"
                aria-label={t("request")}
                enterKeyHint="send"
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                maxLength={1000}
                value={message}
                readOnly={pending}
                placeholder={t(ids.length > 1 ? "exampleMany" : "example")}
                onChange={(event) => {
                  setMessage(event.target.value);
                  setExample(undefined);
                  setReason(undefined);
                }}
              />
              {pending && (
                <div className="flex min-h-[6.25rem] items-center gap-6 px-6 py-4">
                  <AiOrb state="working" />
                  {progress}
                </div>
              )}
              <div
                hidden={pending}
                className="flex flex-wrap gap-1 p-2 min-[375px]:gap-1.5 min-[375px]:p-2.5 [&[hidden]]:hidden"
              >
                {examples.map(({ label, text, icon: Icon }) => (
                  <button
                    key={label}
                    type="button"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--surface)] px-2 text-[0.875rem] font-semibold text-[var(--link)] hover:bg-[var(--tint)] aria-pressed:bg-[var(--action)] aria-pressed:text-[var(--on-action)] min-[375px]:px-2.5 min-[375px]:text-[0.9375rem] sm:px-3"
                    aria-pressed={text === example?.text}
                    disabled={pending}
                    onClick={() => choose(text)}
                  >
                    {Icon && (
                      <Icon
                        aria-hidden
                        className="hidden size-4 min-[375px]:block"
                      />
                    )}
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {reason && (
              <div className="flex flex-wrap items-center gap-x-4">
                <p role="alert" className="font-medium">
                  {t(reason)}
                </p>
                {reason !== "private" && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      timing.manual();
                      manual();
                    }}
                  >
                    {t("manual")}
                  </button>
                )}
              </div>
            )}
            <button
              className="btn btn-main w-full !transition-transform md:w-auto md:justify-self-start md:px-8"
              disabled={pending || !message.trim()}
            >
              {t(pending ? "wait" : "send")}
              <ArrowRightIcon aria-hidden className="size-5" />
            </button>
            <Catalog
              products={products}
              photos={photos}
              onPick={(name) => {
                // Picking a product replaces a bare prefill, but keeps any
                // instructions the customer has already written.
                const draft = message.trim();
                const productOnly = products.some(
                  (p) => p.name[locale] === draft,
                );
                const value =
                  draft && !productOnly ? message.trimEnd() + " " + name : name;
                if (value.length > 1000) return;
                setMessage(value);
                setExample(undefined);
                setReason(undefined);
                field.current?.focus();
              }}
            />
            <details className="-my-2 text-sm text-[var(--muted)] open:mb-0">
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[0.875rem] leading-snug">
                <InformationCircleIcon
                  aria-hidden
                  className="size-4 shrink-0"
                />
                <span className="text-balance" id="order-privacy">
                  {t("privacy")}
                </span>
              </summary>
              <p className="pl-6">{t("processing")}</p>
            </details>
          </form>
        ) : (
          <>
            <p className="break-words text-[var(--muted)]">{message}</p>
            {stale ? (
              <p role="alert">{t("inputChanged")}</p>
            ) : offers ? (
              <Ideas
                offers={offers}
                photos={photos}
                busy={applying}
                onPick={(offer) => void pick(offer)}
              />
            ) : (
              <div className="my-2 grid gap-4 rounded-[1.25rem] bg-[var(--surface)] px-6 py-6">
                <div className="flex items-center gap-6">
                  <AiOrb state="working" />
                  {progress}
                </div>
                {pendingUploads.length > 0 && <p>{t("checking")}</p>}
              </div>
            )}
            <button
              type="button"
              className="text-link justify-self-start"
              disabled={applying}
              onClick={() => {
                timing.edit();
                edit();
              }}
            >
              {t("back")}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/** What we make, shown on the customer's own file. */
function Catalog({
  products,
  photos,
  onPick,
}: {
  products: Offer[];
  photos: EditorPhoto[];
  onPick: (name: string) => void;
}) {
  const t = useTranslations("Instructions");
  const locale = useLocale() as "en" | "sk";
  const preview = photos.find((photo) => photo.thumb || photo.src) ?? photos[0];
  return (
    <details className="min-w-0">
      <summary className="text-link !list-item cursor-pointer py-2.5">
        {t("catalog")}
      </summary>
      <ul className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
        {products.map(({ id, name, size, price, image }) => (
          <li key={id} className="min-w-0">
            <button
              type="button"
              className="grid w-full gap-1.5 text-left"
              onClick={() => onPick(name[locale])}
            >
              <PrintPreview
                material={materialOf(
                  image && "/products/" + image,
                  name[locale],
                )}
                photos={
                  preview
                    ? [{ ...preview, src: preview.thumb ?? preview.src }]
                    : []
                }
                size={
                  (size.options.find((s) => s.common) ?? size.options[0])
                    .dimensions
                }
                className="w-full"
              />
              <span className="min-w-0 break-words text-sm">
                <strong className="block text-[var(--link)]">
                  {name[locale]}
                </strong>
                {price && <span className="text-[var(--muted)]">{price}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Note({
  view,
  sync,
  fallback,
  busy,
}: Props & { fallback: boolean; busy: (state: boolean) => void }) {
  const t = useTranslations("Instructions");
  const previous = view.item.comment ?? "";
  const [draft, setDraft] = useState<string>();
  const [base, setBase] = useState(previous);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [edited, setEdited] = useState(false);
  async function store(text: string) {
    setPending(true);
    setFailed(false);
    try {
      const updated = await saveNote(view.cartId, view.item.id, base, text);
      sync(updated);
      setEdited(true);
      setDraft(undefined);
      busy(false);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="grid gap-2">
      {fallback && !edited && previous && <p role="status">{t("fallback")}</p>}
      {draft === undefined ? (
        <>
          {previous && (
            <div>
              <strong>{t("note")}</strong>
              <p className="whitespace-pre-wrap break-words">{previous}</p>
            </div>
          )}
          <button
            type="button"
            className="text-link justify-self-start gap-2"
            onClick={() => {
              setBase(previous);
              setDraft(previous);
              busy(true);
            }}
          >
            <PencilSquareIcon className="size-5" aria-hidden />
            {t(previous ? "edit" : "add")}
          </button>
        </>
      ) : (
        <>
          <label className="grid gap-2 font-semibold">
            <FieldLabel required={false}>{t("note")}</FieldLabel>
            <textarea
              autoFocus
              maxLength={3000}
              value={draft}
              className="input w-full font-normal"
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <p className="text-sm text-[var(--muted)]">{t("explain")}</p>
          <div className="flex flex-wrap gap-4">
            <button
              className="btn btn-quiet"
              disabled={pending}
              onClick={() => store(draft)}
            >
              {t("save")}
            </button>
            {previous && (
              <button
                className="text-link"
                disabled={pending}
                onClick={() => store("")}
              >
                {t("clear")}
              </button>
            )}
            <button
              className="text-link"
              disabled={pending}
              onClick={() => {
                setDraft(undefined);
                setFailed(false);
                busy(false);
              }}
            >
              {t("cancel")}
            </button>
          </div>
          {failed && <p role="alert">{t("failed")}</p>}
        </>
      )}
    </div>
  );
}
