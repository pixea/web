"use client";

import { useLocale, useTranslations } from "next-intl";
import Script from "next/script";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { startLoading } from "@/lib/loading";
import { startGoogle, finishGoogle } from "./google-actions";
import styles from "./google-button.module.css";

const googleButtonHeight = 40;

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
      shape: "rectangular";
      logo_alignment: "center";
      theme: "outline" | "outline_dark";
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
  const { resolvedTheme } = useTheme();
  const button = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<
    "loading" | "blocked" | { id: GoogleIdentity }
  >("loading");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const google = (
      window as Window & { google?: { accounts: { id: GoogleIdentity } } }
    ).google;
    if (!loaded || !google) return;
    let active = true;
    const id = google.accounts.id;
    async function prepare() {
      const nonce = await startGoogle();
      if (!active) return;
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
      setStatus({ id });
    }

    void prepare().catch(() => setStatus("blocked"));
    return () => {
      active = false;
    };
  }, [client, loaded, path]);

  useEffect(() => {
    const element = button.current;
    const frame = element?.parentElement;
    if (typeof status === "string" || !element || !frame) return;
    const { id } = status;
    const resize = new ResizeObserver(() => {
      if (!frame.clientWidth || !frame.clientHeight) return;
      const scale = frame.clientHeight / googleButtonHeight;
      const width = Math.min(400, Math.round(frame.clientWidth / scale));
      element.style.width = `${width}px`;
      element.style.transform = `scale(${scale})`;
      frame.removeAttribute("data-focused");
      element.replaceChildren();
      try {
        id.renderButton(element, {
          locale,
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "center",
          theme: resolvedTheme === "dark" ? "outline_dark" : "outline",
          size: "large",
          width,
        });
        if (!element.hasChildNodes()) setStatus("blocked");
      } catch {
        setStatus("blocked");
      }
    });
    const syncFocus = () => {
      requestAnimationFrame(() =>
        frame.toggleAttribute(
          "data-focused",
          frame.contains(document.activeElement),
        ),
      );
    };
    window.addEventListener("blur", syncFocus);
    window.addEventListener("focus", syncFocus);
    resize.observe(frame);
    return () => {
      window.removeEventListener("blur", syncFocus);
      window.removeEventListener("focus", syncFocus);
      frame.removeAttribute("data-focused");
      resize.disconnect();
      element.replaceChildren();
    };
  }, [locale, resolvedTheme, status]);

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
        <span className="flex items-center gap-3 text-sm text-[var(--muted)] before:h-px before:flex-1 before:bg-[var(--line)] after:h-px after:flex-1 after:bg-[var(--line)]">
          {t("or")}
        </span>
        <div className={styles.frame} aria-busy={busy} inert={busy}>
          <div ref={button} style={{ height: googleButtonHeight }} />
        </div>
        {failed && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {t("googleError")}
          </p>
        )}
      </div>
    </>
  );
}
