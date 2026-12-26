"use client";

import {
  Square2StackIcon,
  ArrowUturnLeftIcon,
} from "@heroicons/react/24/outline";
import { Dialog } from "@radix-ui/themes";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import type { EditorView } from "@/hooks/useCart/editor";
import {
  batchCopiesAction,
  mixSizesAction,
  undoPrintAction,
  type PrintSelection,
  type SizeQuote,
} from "@/hooks/useCart/mix";
import { leaveTo } from "@/lib/loading";

type Batch = { id: string; saved: string; quantity: number };
type Change = Batch | PrintSelection;

export function useQuote(request?: Change) {
  const [result, setResult] = useState<{ request: Change; quote: SizeQuote }>();
  const [saving, setSaving] = useState(false);
  const quote =
    request && result?.request === request ? result.quote : undefined;
  useEffect(() => {
    if (!request) return;
    let active = true;
    const timer = setTimeout(async () => {
      const quote = await price(request);
      if (active) setResult({ request, quote });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [request]);
  async function submit() {
    if (!request || !quote?.ok || saving) return;
    setSaving(true);
    const confirmed = await price(request, quote);
    setSaving(false);
    if (confirmed.ok) return confirmed;
    setResult({ request, quote: confirmed });
  }
  return { quote, saving, submit };
}

async function price(
  change: Change,
  confirmed?: SizeQuote,
): Promise<SizeQuote> {
  try {
    return await ("quantity" in change
      ? batchCopiesAction(change.id, change.saved, change.quantity, confirmed)
      : mixSizesAction(change, confirmed));
  } catch {
    return { ok: false, error: "changed" };
  }
}

export function ChangeSummary({
  quote,
  bag,
}: {
  quote?: SizeQuote;
  bag: string;
}) {
  const t = useTranslations("OrderItem");
  const format = useFormatter();
  const money = (value: number) =>
    format.number(value / 100, { style: "currency", currency: "EUR" });
  if (!quote)
    return (
      <p role="status" className="text-sm">
        {t("pending")}
      </p>
    );
  if (!quote.ok)
    return (
      <p role="alert" className="text-sm text-[var(--danger)]">
        {quote.error === "changed" ? (
          <>
            {t("changed")}{" "}
            <a className="underline" href={bag}>
              {t("bag")}
            </a>
          </>
        ) : (
          t(`errors.${quote.error}`)
        )}
      </p>
    );
  return (
    <div aria-live="polite" className="grid gap-2 text-sm tabular-nums">
      <strong>{t("total")}</strong>
      <div className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3 gap-y-2 text-right">
        <span className="text-left">{t("before")}</span>
        <span>{t("printCount", { count: quote.previousPrints })}</span>
        <span>{money(quote.before)}</span>
        <strong className="text-left">{t("after")}</strong>
        <strong>{t("printCount", { count: quote.prints })}</strong>
        <strong className="text-lg">{money(quote.total)}</strong>
      </div>
    </div>
  );
}

export function Undo({ id, kind }: { id: string; kind: "copies" | "sizes" }) {
  const t = useTranslations("OrderItem");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function undo() {
    setBusy(true);
    try {
      await undoPrintAction(id);
      window.location.reload();
    } catch {
      setFailed(true);
    }
  }
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-3 rounded-xl bg-[var(--tint)] px-3 text-sm"
    >
      {failed ? (
        <button className="text-link" onClick={() => location.reload()}>
          {t("changed")} {t("reload")}
        </button>
      ) : (
        <>
          {t(kind === "copies" ? "updated" : "resized")}
          <button className="text-link gap-2" disabled={busy} onClick={undo}>
            <ArrowUturnLeftIcon aria-hidden className="size-4" />
            {t("undo")}
          </button>
        </>
      )}
    </div>
  );
}

export function BatchCopies({
  view,
  sync,
  bag,
  disabled,
}: {
  view: EditorView;
  sync: (view: EditorView) => void;
  bag: string;
  disabled: boolean;
}) {
  const t = useTranslations("OrderItem");
  const order = useTranslations("Order");
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [change, setChange] = useState<Batch>();
  const [undo, setUndo] = useState<{ id: string; saved: string }>();
  const { quote, saving, submit } = useQuote(change);
  const {
    item: { files, id },
    saved,
  } = view;
  const counts = files.items.map((file) => file.pieces ?? files.pieces ?? 1);
  const same = counts.every((n) => n === counts[0]) ? counts[0] : undefined;
  function choose(quantity: number, text = "") {
    setInput(text);
    setChange(
      quantity && quantity !== same ? { id, saved, quantity } : undefined,
    );
  }
  async function apply() {
    const result = await submit();
    if (result?.view && result.undo) {
      sync(result.view);
      setUndo({ id: result.undo, saved: result.view.saved });
      setOpen(false);
    }
  }
  return (
    <div className="grid gap-2">
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!saving) {
            choose(0);
            setOpen(next);
          }
        }}
      >
        <Dialog.Trigger>
          <button
            type="button"
            className="text-link justify-self-start gap-2 text-left"
            disabled={disabled}
          >
            <Square2StackIcon aria-hidden className="size-5 shrink-0" />
            {t("batchTitle")}
          </button>
        </Dialog.Trigger>
        <Dialog.Content maxWidth="430px">
          <Dialog.Title>{t("batch")}</Dialog.Title>
          <Dialog.Description className="sr-only">
            {t("batchTitle")}
          </Dialog.Description>
          <fieldset disabled={saving} className="grid min-w-0 gap-5">
            <div className="grid grid-cols-[repeat(4,1fr)_1.45fr] gap-1.5">
              {[1, 2, 3, 4].map((n) => (
                <button
                  type="button"
                  key={n}
                  className="btn btn-quiet !min-w-0 !px-0 aria-pressed:bg-[var(--tint)] aria-pressed:shadow-[inset_0_0_0_2px_var(--link)]"
                  aria-pressed={!input && (change?.quantity ?? same) === n}
                  onClick={() => choose(n)}
                >
                  {n}
                </button>
              ))}
              <input
                aria-label={t("batch")}
                className="input min-w-0 !px-1 text-center"
                inputMode="numeric"
                placeholder={t("customCount")}
                value={input}
                onChange={(event) => {
                  const text = event.target.value
                    .replace(/\D/g, "")
                    .slice(0, 3);
                  choose(Number(text), text);
                }}
              />
            </div>
            {change ? (
              <ChangeSummary quote={quote} bag={bag} />
            ) : (
              <p className="text-sm">
                {t("photoCount", { count: counts.length })} ·{" "}
                {t("printCount", {
                  count: counts.reduce((sum, n) => sum + n, 0),
                })}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-4">
              <Dialog.Close>
                <button className="text-link">{order("cancel")}</button>
              </Dialog.Close>
              <button
                type="button"
                className="btn btn-main grow"
                disabled={!quote?.ok || change?.saved !== saved}
                onClick={apply}
              >
                {t("applyAll")}
              </button>
            </div>
          </fieldset>
        </Dialog.Content>
      </Dialog.Root>
      {undo?.saved === saved && <Undo id={undo.id} kind="copies" />}
    </div>
  );
}

export function SharperSize({
  request,
  label,
  bag,
  count,
}: {
  request: PrintSelection;
  label: string;
  bag: string;
  count: number;
}) {
  const check = useTranslations("PhotoCheck");
  const t = useTranslations("OrderItem");
  const {
    id,
    saved,
    photos: [photo],
    size: {
      dimensions: [width, height],
    },
  } = request;
  const change = useMemo<PrintSelection>(
    () => ({
      id,
      saved,
      photos: [photo],
      mode: "move",
      size: { dimensions: [width, height] },
    }),
    [id, saved, photo, width, height],
  );
  const { quote, saving, submit } = useQuote(change);
  return (
    <div className="grid w-full gap-3">
      <p>{check("smaller")}</p>
      <ChangeSummary quote={quote} bag={bag} />
      <button
        type="button"
        disabled={!quote?.ok || saving}
        className="btn btn-main"
        onClick={async () => {
          if (await submit()) leaveTo(bag);
        }}
      >
        {check("change", { size: label })} · {t("copyCount", { count })}
      </button>
    </div>
  );
}
