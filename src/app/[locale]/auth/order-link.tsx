"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import Access from "./access";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";

export default function OrderLink({
  id,
  signedIn,
  conversation,
}: {
  id: string;
  signedIn: boolean;
  conversation: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("Auth.orderLink");
  const key = useRef<string | null>(null);
  const [email, setEmail] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);

  const open = useCallback(
    async (confirmed: boolean) => {
      setBusy(true);
      const redirect =
        getPathname({
          locale,
          href: { pathname: "/receipt/[id]", params: { id } },
        }) + (conversation ? "#conversation" : "");
      try {
        const result = await fetch("/api/order-access", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id, locale, key: key.current, confirmed }),
        });
        if (result.status === 204) {
          window.location.replace(redirect);
          return;
        }
        if (result.status === 401 && !signedIn) {
          window.location.replace(
            `/${locale}/auth?` +
              new URLSearchParams({ redirect, error: "OrderLink" }),
          );
          return;
        }
        if (result.status === 409) setEmail(await result.text());
        else setFailed(true);
      } catch {
        setFailed(true);
      }
      setBusy(false);
    },
    [id, locale, signedIn, conversation],
  );

  useEffect(() => {
    if (key.current !== null) return;
    key.current = window.location.hash.slice(1);
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
    void open(false);
  }, [open]);

  return (
    <Access>
      {failed ? (
        <>
          <p role="alert">{t(signedIn ? "account" : "failed")}</p>
          <Link className="text-link" href="/auth">
            {t("profile")}
          </Link>
        </>
      ) : email ? (
        <>
          <p className="text-lg [overflow-wrap:anywhere]">
            {t("merge", { email })}
          </p>
          <button
            type="button"
            className="btn btn-main"
            onClick={() => open(true)}
            disabled={busy}
          >
            {t("continue")}
          </button>
          <Link
            href={{ pathname: "/order", query: { bag: "1" } }}
            className="text-link justify-self-center"
          >
            {t("cancel")}
          </Link>
        </>
      ) : (
        <p role="status">{t("opening")}</p>
      )}
    </Access>
  );
}
