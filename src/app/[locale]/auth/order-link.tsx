"use client";

import { Button, Text } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import Access from "./access";
import { getPathname, Link } from "@/i18n/routing";

export default function OrderLink({
  id,
  signedIn,
}: {
  id: string;
  signedIn: boolean;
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
      const redirect = getPathname({
        locale,
        href: { pathname: "/receipt/[id]", params: { id } },
      });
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
    [id, locale, signedIn],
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
          <Text role="alert">{t(signedIn ? "account" : "failed")}</Text>
          <Link className="underline text-blue-11" href="/auth">
            {t("profile")}
          </Link>
        </>
      ) : email ? (
        <>
          <Text size="5" className="[overflow-wrap:anywhere]">
            {t("merge", { email })}
          </Text>
          <Button size="3" onClick={() => open(true)} loading={busy}>
            {t("continue")}
          </Button>
          <Link
            href={{ pathname: "/order", query: { bag: "1" } }}
            className="text-center underline"
          >
            {t("cancel")}
          </Link>
        </>
      ) : (
        <Text role="status">{t("opening")}</Text>
      )}
    </Access>
  );
}
