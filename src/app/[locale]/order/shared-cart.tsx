"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { leaveSharedCartAction } from "@/hooks/useCart/sharing";
import type { EditorView } from "@/hooks/useCart/editor";

export function LiveCart({
  saved,
  item,
  fresh,
  sync,
  resumed,
  authenticated,
}: {
  saved: string;
  item?: string;
  /** Nothing is in this item yet, so photos added elsewhere open instead. */
  fresh?: boolean;
  sync?: (next: EditorView) => void;
  resumed: boolean;
  authenticated: boolean;
}) {
  const router = useRouter();
  const locale = useLocale() as Locales;
  const t = useTranslations("Phone");
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!resumed && !authenticated) return;
    let active = true;
    let pending = false;
    const controller = new AbortController();
    async function check() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const query = new URLSearchParams({ saved });
        if (item) query.set("item", item);
        const response = await fetch("/api/phone?" + query, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!active) return;
        if (response.status === 410)
          return window.location.replace(
            getPathname({ locale, href: "/order" }),
          );
        if (response.status === 409) {
          setOffline(false);
          if (item)
            return window.location.replace(
              getPathname({
                locale,
                href: fresh
                  ? "/order"
                  : { pathname: "/order", query: { bag: 1 } },
              }),
            );
          return router.refresh();
        }
        if (!response.ok) throw new Error();
        setOffline(false);
        if (response.status === 204) return;
        const next = (await response.json()) as EditorView;
        if (active) sync?.(next);
      } catch {
        if (active) setOffline(true);
      } finally {
        pending = false;
      }
    }
    const timer = setInterval(check, 1800);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, [saved, item, fresh, sync, resumed, authenticated, router, locale]);
  return offline ? (
    <p role="status" className="text-sm text-[var(--danger)]">
      {t("offline")}
    </p>
  ) : null;
}

export function PreviousCart() {
  const locale = useLocale() as Locales;
  return (
    <button
      className="text-link mb-4 text-sm"
      onClick={async () => {
        await leaveSharedCartAction();
        location.replace(getPathname({ locale, href: "/order" }));
      }}
    >
      {locale === "sk" ? "Späť k pôvodnému košíku" : "Back to previous cart"}
    </button>
  );
}

/** The reminder link ran out, so only the customer's own bag is left. */
export function EndedCart() {
  const t = useTranslations("Phone");
  const locale = useLocale() as Locales;
  return (
    <div className="mx-auto flex max-w-lg flex-wrap items-center gap-x-3 p-6 text-sm">
      <strong>{t("ended")}</strong>
      <button
        type="button"
        className="text-link"
        onClick={async () => {
          await leaveSharedCartAction();
          location.replace(getPathname({ locale, href: "/order" }));
        }}
      >
        {t("own")}
      </button>
    </div>
  );
}
