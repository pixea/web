"use client";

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
    <div className="mt-3 text-sm">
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
        className="underline underline-offset-2 text-blue-11 font-medium py-2"
        disabled={checking}
        onClick={() => poll.current()}
      >
        {sk ? "Skontrolovať platbu" : "Check payment"}
      </button>
    </div>
  );
}
