"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { Alert } from "@/components/shop/alert";
import { AiOrb } from "@/components/shop/ai-orb";
import { Copies } from "@/components/shop/copies";
import { FileNumber } from "@/components/shop/file-number";
import { sizeLabel, toSize } from "@/components/shop/print";
import {
  PrintPreview,
  type PreviewPhoto,
} from "@/components/shop/print-preview";
import { StepBar, Steps } from "@/components/shop/steps";
import {
  saveCartItemConfigurationAction,
  saveCartItemSizeAction,
  savePiecesAction,
} from "@/shop/cart/actions";
import {
  confirmOrder,
  suggest,
  type Suggestion,
} from "@/shop/cart/instructions";
import { Link, useRouter } from "@/i18n/navigation";
import type { Locales } from "@/i18n/locales";
import { getPathname } from "@/i18n/routing";
import { useReady } from "@/hooks/useReady";
import { leaveTo } from "@/lib/loading";
import { ask } from "@/shop/instructions/ask";
import { isPrivate, requestLimit } from "@/shop/instructions/check";
import type { OrderPlan } from "@/shop/instructions/plan";
import { orderTiming } from "@/shop/instructions/timing";
import { rangeLabel } from "@/shop/request";
import { Ideas } from "./ideas";
import Remove from "./remove";

export type ReviewItem = {
  id: string;
  productId?: string;
  name: string;
  /** What the customer calls its files. */
  numbers: number[];
  photos: PreviewPhoto[];
  size?: number[];
  sizes: number[][];
  /** Finish, frame and so on, with the chosen value. */
  options: {
    id: string;
    name: string;
    value: string;
    required: boolean;
    choices: { id: string; name: string }[];
  }[];
  details: string[];
  perPhoto: boolean;
  /** Missing when the photos have different counts. */
  copies?: number;
  price?: ReactNode;
  error?: string;
  note?: string;
  /** Never described nor confirmed, so it has to be opened first. */
  unchecked: boolean;
};

const DELAY = 350;

export default function Review({
  cartId,
  saved,
  assisted,
  items,
  files,
  unused,
  text,
  subtotal,
  waiting,
  addItem,
}: {
  cartId: string;
  saved: string;
  assisted: boolean;
  items: ReviewItem[];
  files: (PreviewPhoto & { number: number })[];
  unused: number[];
  /** The order in the customer's words. */
  text?: string;
  /** Missing while something can't be priced. */
  subtotal?: number;
  /** Items the customer hasn't checked yet. */
  waiting: boolean;
  addItem?: ReactNode;
}) {
  const t = useTranslations("Instructions");
  const print = useTranslations("Print");
  const item = useTranslations("OrderItem");
  const locale = useLocale() as Locales;
  const format = useFormatter();
  const [saving, setSaving] = useState(0);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [refreshing, refresh] = useTransition();
  const router = useRouter();
  const field = useRef<HTMLTextAreaElement>(null);
  const [message, setMessage] = useState("");
  const ready = useReady();
  const busy = !ready || saving > 0 || refreshing || leaving || asking;
  const blocked =
    subtotal === undefined ||
    items.some(({ error, unchecked }) => error || unchecked);

  async function save(change: () => Promise<unknown>) {
    setSaving((n) => n + 1);
    setFailed(false);
    try {
      await change();
    } catch {
      setFailed(true);
    }
    refresh(() => router.refresh());
    setSaving((n) => n - 1);
  }
  async function proceed() {
    if (blocked || subtotal === undefined) return;
    setLeaving(true);
    try {
      if (waiting) {
        await confirmOrder(saved, subtotal);
        const timing = orderTiming(locale);
        timing.ready(files.length, false, false);
        timing.finish(false, true);
      }
      leaveTo(
        getPathname({
          locale,
          href: { pathname: "/order", query: { bag: 1 } },
        }),
      );
    } catch {
      setFailed(true);
      setLeaving(false);
      refresh(() => router.refresh());
    }
  }

  const list = (
    <div className="grid min-w-0 gap-3 md:col-start-1 md:row-span-2 md:row-start-1">
      {items.map((entry) => (
        <ItemCard
          key={entry.id}
          item={entry}
          cartId={cartId}
          disabled={leaving || asking}
          save={save}
        />
      ))}
      {unused.length > 0 && (
        <div className="flex items-center gap-3.5 rounded-[1.25rem] bg-[var(--surface)] p-3">
          <PrintPreview
            className="w-14 !bg-transparent"
            photos={files.filter(({ number }) => number === unused[0])}
          />
          <p className="min-w-0 flex-1">
            {t.rich("unused", {
              count: unused.length,
              files: rangeLabel(unused),
              b: (chunks) => <strong>{chunks}</strong>,
            })}
          </p>
          {assisted && (
            <button
              type="button"
              className="text-link shrink-0"
              onClick={() => {
                setMessage(
                  t("addUnused", {
                    count: unused.length,
                    files: rangeLabel(unused),
                  }) + " ",
                );
                requestAnimationFrame(() => {
                  const input = field.current;
                  input?.focus();
                  input?.setSelectionRange(
                    input.value.length,
                    input.value.length,
                  );
                });
              }}
            >
              {t("use")}
            </button>
          )}
        </div>
      )}
      {addItem ?? (
        <Link
          href={{ pathname: "/order", query: { step: "files" } }}
          className="text-link gap-1.5 justify-self-start"
        >
          <PlusIcon aria-hidden className="size-5" />
          {print("add")}
        </Link>
      )}
    </div>
  );
  return (
    <>
      <Steps
        current={1}
        links={[{ pathname: "/order", query: { step: "files" } }]}
      />
      <h2>{t("items")}</h2>
      {waiting && text && (
        <p className="mt-1 text-[var(--muted)]">{t("suggested")}</p>
      )}
      <div
        className={
          text
            ? "mt-5 grid items-start gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] md:grid-rows-[auto_1fr] md:gap-x-10"
            : "mt-5 grid gap-4"
        }
      >
        {text && (
          <Request
            key={text}
            {...{ cartId, saved, text, files, assisted, message }}
            onMessage={setMessage}
            field={field}
            disabled={saving > 0 || refreshing || leaving}
            onBusy={setAsking}
            onApplied={() => refresh(() => router.refresh())}
          >
            {list}
          </Request>
        )}
        {!text && list}
      </div>
      {failed && (
        <div className="mt-4">
          <Alert>{t("reviewChanged")}</Alert>
        </div>
      )}
      <StepBar
        back={{ pathname: "/order", query: { step: "files" } }}
        info={
          subtotal !== undefined && (
            <>
              <p className="text-sm text-[var(--muted)] max-[359px]:sr-only">
                {print("total")}
              </p>
              <p className="whitespace-nowrap text-lg font-bold leading-tight tabular-nums min-[375px]:text-2xl">
                {format.number(subtotal / 100, {
                  style: "currency",
                  currency: "EUR",
                })}
              </p>
            </>
          )
        }
      >
        <button
          type="button"
          className="btn btn-main shrink-0"
          disabled={busy || blocked}
          aria-busy={leaving}
          onClick={() => void proceed()}
        >
          {item("continue")}
        </button>
      </StepBar>
    </>
  );
}

function ItemCard({
  item,
  cartId,
  disabled,
  save,
}: {
  item: ReviewItem;
  cartId: string;
  disabled: boolean;
  save: (change: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useTranslations("OrderItem");
  const help = useTranslations("Instructions");
  const print = useTranslations("Print");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<number>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { id, productId, sizes, options } = item;
  const editor = {
    pathname: "/order/item/[id]" as const,
    params: { id },
    query: { bag: 1 },
  };
  const size = item.size?.join("x") ?? "";
  // Clicks count at once and are saved together after a short pause.
  function changeCopies(value: number) {
    setDraft(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      await save(() =>
        savePiecesAction(id, productId!, value, undefined, cartId),
      );
      setDraft((now) => (now === value ? undefined : now));
    }, DELAY);
  }
  const select = "input min-w-0 w-full";
  return (
    <section
      aria-label={[item.name, rangeLabel(item.numbers)]
        .filter(Boolean)
        .join(" ")}
      className="review-item grid gap-3 rounded-[1.25rem] border border-[var(--line)] p-3 [overflow-wrap:anywhere]"
    >
      <div className="flex min-w-0 gap-3.5">
        <PrintPreview className="w-28" photos={item.photos} size={item.size} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {item.numbers.length > 0 && (
            <FileNumber className="mb-1 h-auto min-h-7 w-fit max-w-full py-1">
              {rangeLabel(item.numbers)}
            </FileNumber>
          )}
          <h3 className="text-lg font-bold leading-snug">
            {item.name}
            {item.size && <> {sizeLabel(toSize(item.size), locale)} cm</>}
          </h3>
          {item.details.map((detail) => (
            <p key={detail} className="text-sm text-[var(--muted)]">
              {detail}
            </p>
          ))}
          {item.note && (
            <p className="text-sm text-[var(--danger)]">{item.note}</p>
          )}
          <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3">
            <strong className="text-lg tabular-nums">{item.price}</strong>
            {item.unchecked || !productId || !item.copies ? (
              productId && (
                <Link href={editor} className="text-link">
                  {t("edit")}
                </Link>
              )
            ) : (
              <button
                type="button"
                className="text-link"
                aria-expanded={open}
                aria-label={
                  (open ? print("done") : print("edit")) + ", " + item.name
                }
                onClick={() => setOpen(!open)}
              >
                {open ? print("done") : print("edit")}
              </button>
            )}
          </div>
        </div>
      </div>
      {item.error && <Alert>{item.error}</Alert>}
      {(open || !productId || item.unchecked || !item.copies) && (
        <div className="grid gap-3 border-t border-[var(--line)] pt-3">
          {open && item.copies && (
            <fieldset disabled={disabled} className="grid min-w-0 gap-3">
              <div className="flex items-center justify-between gap-3">
                <strong>
                  {!item.perPhoto
                    ? t("sets")
                    : item.photos.length > 1
                      ? help("copiesEach")
                      : print("copies")}
                </strong>
                <Copies
                  label={print("copiesOf", { name: item.name })}
                  value={draft ?? item.copies}
                  onChange={changeCopies}
                />
              </div>
              <div className="grid gap-3 min-[430px]:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold">
                  {print("size")}
                  <select
                    className={select}
                    value={size}
                    onChange={({ target: { value } }) => {
                      const [a, b] = value.split("x").map(Number);
                      void save(() =>
                        saveCartItemSizeAction(
                          id,
                          productId!,
                          { dimensions: [a, b] },
                          cartId,
                        ),
                      );
                    }}
                  >
                    {!size && <option value="" />}
                    {sizes.map((dimensions) => (
                      <option
                        key={dimensions.join("x")}
                        value={dimensions.join("x")}
                      >
                        {sizeLabel(toSize(dimensions), locale)} cm
                      </option>
                    ))}
                  </select>
                </label>
                {options.map((option) => (
                  <label
                    key={option.id}
                    className="grid gap-1 text-sm font-semibold"
                  >
                    {option.name}
                    <select
                      className={select}
                      value={option.value}
                      onChange={({ target: { value } }) =>
                        void save(() =>
                          saveCartItemConfigurationAction(
                            id,
                            productId!,
                            { id: option.id, value },
                            cartId,
                          ),
                        )
                      }
                    >
                      {(!option.required || !option.value) && (
                        <option value="">
                          {option.required ? "" : t("none")}
                        </option>
                      )}
                      {option.choices.map((choice) => (
                        <option key={choice.id} value={choice.id}>
                          {choice.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="flex flex-wrap items-center gap-x-6">
            {open && (
              <Link href={editor} className="text-link">
                {help("fine")}
              </Link>
            )}
            <Remove id={id} count={item.photos.length} />
          </div>
        </div>
      )}
    </section>
  );
}

type Problem =
  "private" | "quantity" | "clarify" | "unsupported" | "changed" | "unread";

/** What the customer asked for, and a place to ask for changes. */
function Request({
  cartId,
  saved,
  text,
  files,
  assisted,
  disabled,
  message,
  onMessage,
  field,
  onBusy,
  onApplied,
  children,
}: {
  cartId: string;
  saved: string;
  text: string;
  files: (PreviewPhoto & { id: string; number: number })[];
  assisted: boolean;
  disabled: boolean;
  message: string;
  onMessage: (text: string) => void;
  field: React.RefObject<HTMLTextAreaElement | null>;
  onBusy: (busy: boolean) => void;
  onApplied: () => void;
  /** The items, between the two on a phone. */
  children: ReactNode;
}) {
  const t = useTranslations("Instructions");
  const order = useTranslations("Order");
  const locale = useLocale();
  const [rewriting, setRewriting] = useState<string>();
  const [problem, setProblem] = useState<Problem>();
  const [pending, setPending] = useState(false);
  const [offers, setOffers] =
    useState<{ plan: OrderPlan; price: Suggestion }[]>();
  const controller = useRef<AbortController>(undefined);
  useEffect(() => () => controller.current?.abort(), []);
  // Words typed before the page could react are still in the field.
  const keepTyped = useEffectEvent(() => {
    const typed = field.current?.value;
    if (typed && !message) onMessage(typed);
  });
  useEffect(() => keepTyped(), []);
  const replace = rewriting !== undefined;
  const input = rewriting ?? message;

  function finish(why?: Problem) {
    setProblem(why);
    setPending(false);
    onBusy(false);
    if (why) return;
    setOffers(undefined);
    setRewriting(undefined);
    onMessage("");
    onApplied();
  }
  const about = (plan: OrderPlan) => ({
    saved,
    text: input,
    order: plan,
    replace,
  });
  async function submit() {
    if (!input.trim() || pending || disabled) return;
    if (isPrivate(input)) return setProblem("private");
    const { signal } = (controller.current = new AbortController());
    setPending(true);
    setProblem(undefined);
    setOffers(undefined);
    onBusy(true);
    try {
      const answer = await ask(
        {
          cart: cartId,
          ids: files.map(({ id }) => id),
          text: input,
          locale,
          replace,
        },
        signal,
      );
      if (signal.aborted) return;
      if (answer === "changed") {
        onApplied();
        return finish("changed");
      }
      if (!answer) return finish("unread");
      if (answer.kind === "quantity" || answer.kind === "clarify")
        return finish(answer.kind);
      if (answer.kind === "unavailable") return finish("unsupported");
      if (answer.kind === "direct") {
        const done = await suggest(about(answer.choices[0]), true);
        if (!("error" in done)) return finish();
        if (done.error === "changed") onApplied();
        return finish(done.error);
      }
      const valid = [];
      for (const plan of answer.choices) {
        const price = await suggest(about(plan));
        if (!("error" in price)) valid.push({ plan, price });
      }
      if (!valid.length) return finish("unsupported");
      setOffers(valid);
      setPending(false);
      onBusy(false);
    } catch {
      if (!signal.aborted) finish("unread");
    }
  }
  const form = (label: string, action: string) => (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label htmlFor="print-request" className="font-semibold">
        {label}
      </label>
      <div className="flex items-end gap-2.5">
        <textarea
          id="print-request"
          ref={field}
          autoFocus={replace}
          rows={replace ? 3 : 1}
          maxLength={replace ? requestLimit : 1000}
          readOnly={pending}
          value={input}
          enterKeyHint="send"
          className="input min-w-0 flex-1 resize-none [field-sizing:content] max-h-60"
          onKeyDown={(event) => {
            if (
              event.key !== "Enter" ||
              event.shiftKey ||
              event.nativeEvent.isComposing
            )
              return;
            event.preventDefault();
            void submit();
          }}
          onChange={({ target: { value } }) => {
            setProblem(undefined);
            if (replace) setRewriting(value);
            else onMessage(value);
          }}
        />
        <button
          type="submit"
          className="btn btn-quiet shrink-0"
          disabled={pending || disabled || !input.trim()}
        >
          {action}
        </button>
      </div>
      {pending && (
        <div role="status" className="flex items-center gap-4 py-2">
          <AiOrb state="working" />
          {t("phase.read")}
        </div>
      )}
      {problem && (
        <p role="alert" className="font-medium">
          {t(problem === "changed" ? "inputChanged" : problem)}
        </p>
      )}
    </form>
  );
  return (
    <>
      <div className="grid gap-2 rounded-[1.25rem] bg-[var(--tint)] px-4 py-3.5 md:col-start-2">
        {replace ? (
          <>
            {form(t("request"), t("resend"))}
            <button
              type="button"
              className="text-link justify-self-start"
              disabled={pending}
              onClick={() => {
                setRewriting(undefined);
                setProblem(undefined);
                setOffers(undefined);
              }}
            >
              {order("cancel")}
            </button>
          </>
        ) : (
          <>
            <strong className="text-sm">{t("request")}</strong>
            <p className="whitespace-pre-line [overflow-wrap:anywhere]">
              {text}
            </p>
            {assisted && (
              <button
                type="button"
                className="text-link justify-self-start"
                disabled={pending || disabled}
                onClick={() => setRewriting(text)}
              >
                {t("back")}
              </button>
            )}
          </>
        )}
      </div>
      {children}
      <div className="grid gap-3 md:col-start-2">
        {assisted && !replace && form(t("change"), t("resend"))}
        {offers && (
          <Ideas
            offers={offers}
            photos={files}
            busy={pending || disabled}
            onPick={async ({ plan, price }) => {
              setPending(true);
              onBusy(true);
              const done = await suggest(about(plan), {
                token: price.token,
              }).catch(() => ({ error: "changed" as const }));
              finish("error" in done ? done.error : undefined);
            }}
          />
        )}
      </div>
    </>
  );
}
