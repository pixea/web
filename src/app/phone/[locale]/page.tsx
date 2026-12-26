"use client";

import Image from "next/image";
import { LockClosedIcon } from "@heroicons/react/24/outline";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { joinAction } from "@/hooks/useCart/sharing";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";

export default function JoinCart() {
  const t = useTranslations("Phone");
  const locale = useLocale() as Locales;
  const [token, setToken] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    function readLink() {
      setToken(location.hash.slice(1));
      setOffline(false);
      history.replaceState(null, "", location.pathname);
    }
    const frame = requestAnimationFrame(readLink);
    window.addEventListener("hashchange", readLink);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", readLink);
    };
  }, []);
  async function accept() {
    if (!token || busy) return;
    setBusy(true);
    try {
      const result = await joinAction(token);
      if (!result) return setToken("");
      location.replace(
        getPathname({
          locale,
          href: result.item
            ? { pathname: "/order/item/[id]", params: { id: result.item } }
            : "/order",
        }),
      );
    } catch {
      setOffline(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="grid gap-5">
      <Image
        src="/brand/logo-light.svg"
        alt="Pixea"
        width={112}
        height={44}
        className="mb-[8vh] block dark:hidden"
      />
      <Image
        src="/brand/logo-dark.svg"
        alt="Pixea"
        width={112}
        height={44}
        className="mb-[8vh] hidden dark:block"
      />
      <h1>{t("here")}</h1>
      {token === "" ? (
        <p role="alert">{t("ended")}</p>
      ) : (
        <>
          <p>{t("scope")}</p>
          <p className="mb-2 flex items-center gap-2 text-sm text-[var(--muted)]">
            <LockClosedIcon aria-hidden className="size-5 shrink-0" />
            {t("expiry")} · {t("privacy")}
          </p>
          <button
            className="btn btn-main"
            disabled={busy || !token}
            onClick={accept}
          >
            {t("open")}
          </button>
          {offline && <p role="alert">{t("offline")}</p>}
        </>
      )}
      <a
        className="text-link justify-self-center"
        href={getPathname({ locale, href: "/order" })}
      >
        {t("own")}
      </a>
    </section>
  );
}
