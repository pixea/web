"use client";

import { useLocale, useTranslations } from "next-intl";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { startLoading } from "@/lib/loading";
import { startGoogle, finishGoogle } from "./google-actions";

type GoogleIdentity = {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential: string }) => void;
  }): void;
  renderButton(
    element: HTMLElement,
    options: {
      locale: string;
      text: "continue_with";
      shape: "pill";
      width: number;
      size: "large";
    },
  ): void;
};

export default function GoogleButton({
  client,
  path,
}: {
  client: string;
  path: string;
}) {
  const locale = useLocale();
  const t = useTranslations("Auth");
  const button = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "blocked">(
    "loading",
  );
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const element = button.current;
    const google = (
      window as Window & { google?: { accounts: { id: GoogleIdentity } } }
    ).google;
    if (!loaded || !google || !element) return;
    let active = true;
    const id = google.accounts.id;
    let width = 0;
    const resize = new ResizeObserver(draw);
    function draw() {
      if (!element || !active) return;
      const current = Math.min(400, element.clientWidth);
      if (!current || current === width) return;
      width = current;
      element.replaceChildren();
      id.renderButton(element, {
        locale,
        text: "continue_with",
        shape: "pill",
        size: "large",
        width,
      });
    }

    async function prepare() {
      const nonce = await startGoogle();
      if (!element || !active) return;
      if (!nonce) return setStatus("blocked");
      id.initialize({
        client_id: client,
        nonce,
        callback: async ({ credential }) => {
          if (!active) return;
          setBusy(true);
          setFailed(false);
          const stop = startLoading();
          const target = await finishGoogle(credential, path).catch(
            () => undefined,
          );
          if (target) {
            window.location.replace(target);
            return;
          }
          stop();
          if (!active) return;
          setFailed(true);
          setBusy(false);
          await prepare().catch(() => setStatus("blocked"));
        },
      });
      width = 0;
      draw();
      resize.observe(element);
      setStatus(element.hasChildNodes() ? "ready" : "blocked");
    }

    void prepare().catch(() => setStatus("blocked"));
    return () => {
      active = false;
      resize.disconnect();
      element.replaceChildren();
    };
  }, [client, loaded, locale, path]);

  return (
    <>
      <Script
        src={`https://accounts.google.com/gsi/client?hl=${locale}`}
        referrerPolicy="origin"
        onReady={() => setLoaded(true)}
        onError={() => setStatus("blocked")}
      />
      <div
        className={
          status === "blocked"
            ? "hidden"
            : status === "loading"
              ? "invisible grid min-w-0 gap-4"
              : "grid min-w-0 gap-4"
        }
      >
        <div
          ref={button}
          className="min-h-10 min-w-0"
          aria-busy={busy}
          inert={busy}
        />
        {failed && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {t("googleError")}
          </p>
        )}
        <span className="flex items-center gap-3 text-sm text-[var(--muted)] before:h-px before:flex-1 before:bg-[var(--line)] after:h-px after:flex-1 after:bg-[var(--line)]">
          {t("or")}
        </span>
      </div>
    </>
  );
}
