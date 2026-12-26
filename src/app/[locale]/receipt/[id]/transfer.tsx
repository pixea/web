"use client";

import { CheckIcon, Square2StackIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Locales } from "@/i18n/locales";

export default function Transfer({
  locale,
  check,
}: {
  locale: Locales;
  check: () => Promise<boolean | null>;
}) {
  const router = useRouter();
  const [delayed, setDelayed] = useState(false);
  const [checking, setChecking] = useState(false);
  const poll = useRef<() => void>(() => {});
  useEffect(() => {
    let active = true;
    let pending = false;
    let timer: ReturnType<typeof setTimeout>;
    const start = Date.now();
    const refresh = async () => {
      if (!active || pending || document.hidden) return;
      clearTimeout(timer);
      pending = true;
      setChecking(true);
      try {
        const paid = await check();
        if (!active) return;
        if (paid !== false) {
          router.refresh();
          return;
        }
      } catch {
        if (active) setDelayed(true);
      } finally {
        pending = false;
        if (active) setChecking(false);
      }
      if (!active) return;
      const slow = Date.now() - start >= 120000;
      if (slow) setDelayed(true);
      timer = setTimeout(refresh, slow ? 60000 : 15000);
    };
    poll.current = () => {
      setDelayed(true);
      void refresh();
    };
    timer = setTimeout(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [router, check]);
  const sk = locale === "sk";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 border-t border-blue-5 pt-2 text-sm">
      <span role="status">
        {delayed
          ? sk
            ? "Platbu zatiaľ nemáme potvrdenú. Ak ste už zaplatili, neposielajte peniaze znova."
            : "We’re still waiting for confirmation. If you’ve paid, don’t send another transfer."
          : sk
            ? "Čakáme na potvrdenie platby."
            : "Awaiting payment confirmation."}
      </span>{" "}
      <button
        type="button"
        className="min-h-10 text-blue-11 font-medium hover:underline underline-offset-2"
        disabled={checking}
        aria-busy={checking}
        onClick={() => poll.current()}
      >
        {sk ? "Skontrolovať platbu" : "Check payment"}
      </button>
    </div>
  );
}

export function BankValue({
  label,
  value,
  iban = false,
}: {
  label: string;
  value: string;
  iban?: boolean;
}) {
  const t = useTranslations("Checkout");
  const field = useRef<HTMLSpanElement>(null);
  const [notice, setNotice] = useState<"copied" | "manual">();
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(undefined), 3500);
    return () => clearTimeout(timeout);
  }, [notice]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setNotice("copied");
    } catch {
      if (field.current)
        window.getSelection()?.selectAllChildren(field.current);
      setNotice("manual");
    }
  }

  return (
    <div className="relative flex items-center justify-between gap-2">
      <span
        ref={field}
        className="min-w-0 select-all font-medium tabular-nums [overflow-wrap:anywhere]"
      >
        {iban
          ? value.match(/.{1,4}/g)?.map((part, index) => (
              <span key={index} className="mr-1 inline-block">
                {part}
              </span>
            ))
          : value}
      </span>
      <button
        type="button"
        onClick={copy}
        className="grid size-10 shrink-0 place-items-center rounded-lg text-blue-11 hover:bg-blue-4"
        aria-label={t("copy", { field: label })}
        title={t("copy", { field: label })}
      >
        {notice === "copied" ? (
          <CheckIcon className="size-5" />
        ) : (
          <Square2StackIcon className="size-5" />
        )}
      </button>
      {notice && (
        <span
          role="status"
          className="absolute right-0 bottom-full rounded-lg bg-gray-12 py-1 px-2 text-sm text-gray-1"
        >
          {t(notice)}
        </span>
      )}
    </div>
  );
}
