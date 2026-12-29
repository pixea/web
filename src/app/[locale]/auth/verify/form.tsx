"use client";

import { Field } from "@/components/shop/field";
import { useTranslations } from "next-intl";
import { agreeAction, resendCodeAction } from "../actions";
import { Reminders } from "../reminders";
import { startLoading } from "@/lib/loading";
import type { ActionState } from "@/lib/utils";
import { useState, useActionState } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { Link } from "@/i18n/navigation";
import ErrorAlert from "../error-alert";
import { useToastAfter } from "@/components/toast/toast";

const VerifyForm = ({
  email,
  lastPath,
}: {
  email: string;
  lastPath: string;
}) => {
  const t = useTranslations("AuthVerify");
  const auth = useTranslations("Auth");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string>();

  const [resend, send, pending] = useActionState(
    resendCodeAction,
    {} as ActionState,
  );
  useToastAfter(pending, () => {
    if (resend.result === "success")
      return { type: "success", message: t("sent") };
    if (resend.result === "error")
      return { type: "error", message: auth("error.Default") };
    return null;
  });
  return (
    <>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const token = String(data.get("token") ?? "")
            .toUpperCase()
            .replace(/[-\s]/g, "");
          if (!/^[A-Z0-9]{8}$/.test(token)) {
            setError("Verification");
            return;
          }
          setSubmitted(true);
          setError(undefined);
          try {
            const query = new URLSearchParams({
              email,
              token,
              callbackUrl: lastPath,
            });
            const response = await fetch("/api/auth/callback/resend?" + query, {
              headers: { "X-Auth-Return-Redirect": "1" },
            });
            const result = await response.json();
            if (
              result &&
              typeof result === "object" &&
              "url" in result &&
              result.url === window.location.origin + lastPath
            ) {
              startLoading();
              // Signed in either way: a failed preference must not stop anyone.
              if (data.has("reminders")) await agreeAction().catch(() => {});
              window.location.replace(lastPath);
              return;
            }
            setError("Verification");
          } catch {
            setError("Default");
          }
          setSubmitted(false);
        }}
      >
        <Field
          label={t("enterCode")}
          type="text"
          name="token"
          onChange={() => setError(undefined)}
          required
          autoFocus
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={!!error}
          placeholder="XXXX-XXXX"
          className="font-semibold uppercase tracking-[0.16em] placeholder:font-normal placeholder:text-[var(--muted)]"
        />
        {error && (
          <div className="mt-3">
            <ErrorAlert code={error} />
          </div>
        )}
        <div className="mt-3">
          <Reminders />
        </div>
        <button
          type="submit"
          className="btn btn-main mt-4 w-full"
          aria-busy={submitted}
          disabled={submitted || pending}
        >
          {t("continue")}
        </button>
      </form>
      <form
        className="grid grid-cols-[auto_auto] items-center justify-between gap-x-3 gap-y-2"
        action={send}
        onSubmit={() => setError(undefined)}
      >
        <input type="hidden" name="lastPath" value={lastPath} />
        <input type="hidden" name="email" value={email} />
        <Link
          className="text-link gap-1.5 !text-[var(--muted)]"
          href={{ pathname: "/auth", query: { redirect: lastPath } }}
        >
          <ArrowLeftIcon className="size-4" /> {t("back")}
        </Link>
        <button
          type="submit"
          className="text-link justify-end"
          aria-busy={pending}
          disabled={pending || submitted}
        >
          {t("resend")}
        </button>
        <p className="col-span-2 text-sm text-[var(--muted)]">{t("spam")}</p>
      </form>
    </>
  );
};

export default VerifyForm;
