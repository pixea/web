"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";

export default function Resume() {
  const locale = useLocale() as Locales;
  const sk = locale === "sk";
  const cart = getPathname({ locale, href: "/order" });
  const token = useRef<string | null>(null);
  const [status, setStatus] = useState(0);

  const open = useCallback(
    async (confirmed: boolean) => {
      setStatus(0);
      if (!token.current) return setStatus(410);
      try {
        const result = await fetch("/api/cart-return", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: token.current, confirmed }),
        });
        if (result.status === 204)
          return window.location.replace(
            getPathname({
              locale,
              href: { pathname: "/order", query: { bag: "resume" } },
            }),
          );
        setStatus(result.status);
      } catch {
        setStatus(503);
      }
    },
    [locale],
  );
  useEffect(() => {
    function read() {
      if (document.hidden || (!location.hash && token.current !== null)) return;
      token.current = location.hash.slice(1);
      history.replaceState(history.state, "", location.pathname);
      void open(false);
    }
    const frame = requestAnimationFrame(read);
    window.addEventListener("hashchange", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [open]);

  const changed = status === 410;
  const conflict = status === 409;
  const retry = status >= 500;
  const message = conflict
    ? sk
      ? "V tomto prehliadači máte iný košík. Uloženú objednávku môžeme otvoriť osobitne."
      : "There’s another cart in this browser. You can open the saved order separately."
    : changed
      ? sk
        ? "Odkaz už neplatí alebo ste objednávku medzičasom upravili."
        : "The link has expired, was already used or your order has changed."
      : status === 422
        ? sk
          ? "Niektoré fotografie už nie sú dostupné. Skontrolujte košík a nahrajte ich znova."
          : "Some photos are no longer available. Check your cart and upload them again."
        : retry
          ? sk
            ? "Objednávku sa nepodarilo otvoriť."
            : "We couldn’t open your order."
          : sk
            ? "Tento odkaz patrí k inému účtu. Otvorte ho v inom prehliadači."
            : "This link belongs to a different account. Open it in another browser.";
  return (
    <section className="mx-auto my-12 grid max-w-md justify-items-start gap-5">
      {!status ? (
        <p role="status">
          {sk ? "Otvárame objednávku…" : "Opening your order…"}
        </p>
      ) : (
        <>
          <h1>{sk ? "Uložená objednávka" : "Saved order"}</h1>
          <p role="alert">{message}</p>
          {(conflict || retry) && (
            <button className="btn btn-main" onClick={() => open(conflict)}>
              {conflict
                ? sk
                  ? "Otvoriť uloženú objednávku"
                  : "Open saved order"
                : sk
                  ? "Skúsiť znova"
                  : "Try again"}
            </button>
          )}
          <a
            className={conflict || retry ? "text-link" : "btn btn-main"}
            href={
              changed || status === 422
                ? "/" +
                  locale +
                  "/auth?" +
                  new URLSearchParams({ redirect: cart })
                : cart
            }
          >
            {sk ? "Prejsť do môjho košíka" : "Go to my cart"}
          </a>
        </>
      )}
    </section>
  );
}
