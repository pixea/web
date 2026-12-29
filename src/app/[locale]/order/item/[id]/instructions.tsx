"use client";

import { FieldLabel } from "@/components/field-label";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  ArrowRightIcon,
  PencilSquareIcon,
  InformationCircleIcon,
  GiftIcon,
  PhotoIcon,
  CheckIcon,
} from "@heroicons/react/24/outline";
import { AiOrb } from "@/components/shop/ai-orb";
import { Photo } from "@/components/shop/photo";
import { sizeLabel, toSize } from "@/components/shop/print";
import type { EditorView, PrintOptions } from "@/hooks/useCart/editor";
import { suggest, saveNote } from "@/hooks/useCart/instructions";
import { afterPaint, type orderTiming } from "@/shop/instructions/timing";
import type { Plan, Interpretation } from "@/shop/instructions/plan";

type Props = { view: EditorView; sync: (next: EditorView) => void };
type Suggestion = NonNullable<Awaited<ReturnType<typeof suggest>>>;
type Answer = { decision: Interpretation; selection: string };

function requestKey(item: EditorView["item"]) {
  return JSON.stringify([
    item.productId,
    item.size,
    item.configuration,
    item.uploadOrder ?? item.files.items.map((file) => file.id),
    item.files.items
      .filter((f) => f.crop || f.pieces !== 1)
      .map((f) => [f.id, f.pieces, f.crop]),
  ]);
}

export function Instructions({
  view,
  sync,
  manual,
  onApplied,
  timing,
  photos,
  add,
  onEdit,
  product,
  errors,
}: Props & {
  timing: ReturnType<typeof orderTiming>;
  manual: (fallback?: boolean) => void;
  onApplied: () => void;
  photos: { id: string; src?: string; thumb?: string; name: string }[];
  /** The button for adding more photos. */
  add: ReactNode;
  /** Opens the photos with their copies. */
  onEdit: () => void;
  product: PrintOptions;
  errors: boolean;
}) {
  const t = useTranslations("Instructions");
  const order = useTranslations("OrderItem");
  const print = useTranslations("Print");
  const format = useFormatter();
  const locale = useLocale() as "en" | "sk";
  const { item } = view;
  const { files, pendingUploads } = item;
  const ids = item.uploadOrder ?? files.items.map((f) => f.id);
  const key = requestKey(item);
  const [message, setMessage] = useState("");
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
  const [offers, setOffers] = useState<{ plan: Plan; price: Suggestion }[]>();
  const [index, setIndex] = useState(0);
  const [applying, setApplying] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const current = offers?.[index] ?? offers?.[0];
  const planned = answer?.decision.choices[0];
  const stale = answer && answer.selection !== key;
  const ready = !!answer && !stale && !pendingUploads.length;
  const revision = view.saved;
  const result =
    stale || reason === "inputChanged" || reason === "changed"
      ? "stale"
      : current
        ? answer?.decision.kind === "idea"
          ? "idea"
          : "offer"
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
  useEffect(() => {
    if (!ready || !answer) return;
    let active = true;
    async function review(choices: Plan[]) {
      const start = performance.now();
      const valid = [];
      for (const plan of choices) {
        if (!active) return;
        const price = await suggest(item.id, revision, plan);
        if (price) valid.push({ plan, price });
      }
      if (!active) return;
      if (!valid.length) {
        setAnswer(undefined);
        setReason("unsupported");
        return;
      }
      timing.quote(start);
      setOffers(valid);
    }
    review(answer.decision.choices).catch(() => {
      if (active) {
        setAnswer(undefined);
        setReason("changed");
      }
    });
    return () => {
      active = false;
    };
  }, [ready, answer, item.id, revision, timing]);

  function edit() {
    setIndex(0);
    setAnswer(undefined);
    setOffers(undefined);
    setReason(undefined);
    requestAnimationFrame(() => field.current?.focus());
  }
  function leave() {
    controller.current?.abort();
    timing.manual();
    manual();
  }
  async function submit() {
    if (!message.trim() || pending) return;
    if (/[^\s@]+@[^\s@]+\.[^\s@]+|(?:\+?\d[ -]?){9,}/.test(message)) {
      setReason("private");
      return;
    }
    const signal = (controller.current = new AbortController()).signal;
    timing.submit();
    setPending(true);
    setReason(undefined);
    let decision: Interpretation | undefined;
    try {
      const response = await fetch("/api/order-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cart: view.cartId,
          item: item.id,
          ids,
          text: message,
          locale,
        }),
        signal,
      });
      if (response.status === 409) {
        setPending(false);
        setReason("inputChanged");
        return;
      }
      if (response.ok) decision = await response.json();
    } catch {
      if (signal.aborted) return;
    } finally {
      if (!signal.aborted) timing.endpoint();
    }

    if (signal.aborted) return;
    if (!decision) {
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
  async function apply() {
    if (!current || stale || applying) return;
    setApplying(true);
    try {
      const result = await suggest(
        item.id,
        revision,
        current.plan,
        current.price.token,
      );
      if (!result?.applied) throw Error();
      timing.apply();
      onApplied();
    } catch {
      setApplying(false);
      edit();
      setReason("changed");
    }
  }
  const original = files.items[0]?.metadata;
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
  const idea = answer?.decision.kind === "idea";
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
  return (
    <section className="mt-5 grid w-full items-start gap-5 md:mt-12 md:grid-cols-[4fr_5fr] md:gap-12">
      <div className="grid gap-3">
        <div className="flex gap-2 md:grid md:grid-cols-2 md:gap-3">
          {photos.slice(0, 4).map((photo, i) => (
            <div
              key={photo.id}
              className={`relative min-w-0 overflow-hidden rounded-xl bg-[var(--surface)] ${photos.length === 1 ? "aspect-[5/2] w-full md:col-span-2 md:aspect-[4/5]" : "aspect-square flex-1 max-md:max-w-[6.5rem]"}`}
            >
              {photo.thumb || photo.src ? (
                <Photo
                  src={(photo.thumb || photo.src)!}
                  alt={photo.name}
                  sizes="240px"
                  className="size-full"
                />
              ) : null}
              {i === 3 && ids.length > 4 && (
                <span className="absolute inset-0 grid place-items-center bg-black/50 text-xl font-bold text-white">
                  +{ids.length - 3}
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <strong>{print("photoCount", { count: ids.length })}</strong>
          {pendingUploads.length > 0 && (
            <span>
              {t("upload", { done: files.items.length, total: ids.length })}
            </span>
          )}
        </div>
        {pendingUploads.length > 0 && (
          <progress
            aria-label={t("upload", {
              done: files.items.length,
              total: ids.length,
            })}
            className="h-1 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-[var(--line)] [&::-webkit-progress-value]:bg-[var(--link)] [&::-moz-progress-bar]:bg-[var(--link)]"
            value={files.items.length}
            max={ids.length}
          />
        )}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {add}
          <button
            type="button"
            className="text-link"
            disabled={applying}
            onClick={onEdit}
          >
            {t("photos")}
          </button>
        </div>
        {errors && (
          <button
            type="button"
            className="text-link justify-self-start"
            onClick={leave}
          >
            {t("failedUploads")}
          </button>
        )}
      </div>
      <div className="grid min-w-0 gap-2">
        {!answer ? (
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <h1 className="text-2xl md:text-3xl">{t("title")}</h1>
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
                placeholder={t("example")}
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
              <p role="alert" className="font-medium">
                {t(reason)}
              </p>
            )}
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
            <button
              className="btn btn-main w-full !transition-transform"
              disabled={pending || !message.trim()}
            >
              {t(pending ? "wait" : "send")}
              <ArrowRightIcon aria-hidden className="size-5" />
            </button>
          </form>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4">
              <h1 className="text-2xl md:text-3xl">
                {t(idea ? "idea" : "details")}
              </h1>
              {current && !stale && (
                <AiOrb state="done" className="mr-1 mt-1" />
              )}
            </div>
            <p className="break-words text-[var(--muted)]">{message}</p>
            {stale ? (
              <p role="alert">{t("inputChanged")}</p>
            ) : current ? (
              <>
                <div className="grid gap-1">
                  <h2>{current.price.name}</h2>
                  <p>
                    {[
                      sizeLabel(toSize(current.price.size), locale) + " cm",
                      ...current.price.options,
                    ].join(" · ")}
                  </p>
                  <strong>
                    {order(current.price.perPhoto ? "printCount" : "setCount", {
                      count: current.price.quantity,
                    })}
                  </strong>
                  {(current.plan.landscape || current.plan.portrait) && (
                    <p>
                      {t("each")} × {current.plan.each} ·{" "}
                      {current.plan.landscape
                        ? t("landscape") + " × " + current.plan.landscape
                        : t("portrait") + " × " + current.plan.portrait}
                    </p>
                  )}
                  {idea && (
                    <p className="text-[var(--muted)]">
                      {current.plan.budget !== null
                        ? t("within", {
                            amount: format.number(current.plan.budget / 100, {
                              style: "currency",
                              currency: "EUR",
                            }),
                          })
                        : t(current.price.perPhoto ? "separate" : "together", {
                            count: ids.length,
                          })}
                    </p>
                  )}
                  {current.price.soft > 0 && (
                    <p className="text-[var(--danger)]">
                      {t("soft", { count: current.price.soft })}
                    </p>
                  )}
                </div>
                <div className="flex items-baseline justify-between border-t border-[var(--line)] pt-3">
                  <strong className="text-2xl">
                    {format.number(current.price.cents / 100, {
                      style: "currency",
                      currency: "EUR",
                    })}
                  </strong>
                  <span className="text-sm text-[var(--muted)]">
                    {t("delivery")}
                  </span>
                </div>
                <p className="text-sm text-[var(--muted)]">{t("suggested")}</p>
                <button
                  className="btn btn-main"
                  disabled={applying}
                  aria-busy={applying}
                  onClick={apply}
                >
                  {t(idea ? "pick" : "apply")}
                  <ArrowRightIcon aria-hidden className="size-5" />
                </button>
                {offers && offers.length > 1 && (
                  <button
                    className="text-link justify-self-center"
                    disabled={applying}
                    onClick={() => setIndex((index + 1) % offers.length)}
                  >
                    {t("another")}
                  </button>
                )}
              </>
            ) : (
              <div className="my-2 grid gap-4 rounded-[1.25rem] bg-[var(--surface)] px-6 py-6">
                <div className="flex items-center gap-6">
                  <AiOrb state="working" />
                  {progress}
                </div>
                {planned && !planned.landscape && !planned.portrait && (
                  <strong>
                    {t("planned", { count: planned.each * ids.length })}
                  </strong>
                )}
                {pendingUploads.length > 0 && <p>{t("checking")}</p>}
              </div>
            )}
            <button
              className="text-link justify-self-center"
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
        <button
          type="button"
          className="text-link min-h-11 justify-self-center"
          disabled={applying}
          onClick={leave}
        >
          {t("manual")}
        </button>
      </div>
    </section>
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
