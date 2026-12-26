"use client";

import { Button, TextField } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { resendCodeAction } from "../actions";
import type { ActionState } from "@/lib/utils";
import { useState, useActionState } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { Link } from "@/i18n/routing";
import ErrorAlert from "../error-alert";

const VerifyForm = ({
  email,
  lastPath,
}: {
  email: string;
  lastPath: string;
}) => {
  const t = useTranslations("AuthVerify");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string>();

  const [resend, send, pending] = useActionState(
    resendCodeAction,
    {} as ActionState,
  );
  return (
    <>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const token = String(
            new FormData(event.currentTarget).get("token") ?? "",
          )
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
        <label
          htmlFor="verification-code"
          className="mb-1.5 block text-sm font-medium"
        >
          {t("enterCode")}
        </label>
        <TextField.Root
          id="verification-code"
          size="3"
          type="text"
          name="token"
          onChange={() => setError(undefined)}
          required
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={!!error}
          placeholder="XXXX-XXXX"
          className="[&_input]:tracking-[0.16em] [&_input]:uppercase [&_input]:font-medium [&_input]:placeholder:font-normal"
        />
        {error && (
          <div className="mt-3">
            <ErrorAlert code={error} />
          </div>
        )}
        <Button
          size="3"
          type="submit"
          variant="solid"
          className="w-full mt-4 min-h-11"
          loading={submitted}
          disabled={pending}
        >
          {t("continue")}
        </Button>
      </form>
      <form
        className="grid grid-cols-[auto_auto] items-center justify-between gap-x-3 gap-y-2"
        action={send}
        onSubmit={() => setError(undefined)}
      >
        <input type="hidden" name="lastPath" value={lastPath} />
        <input type="hidden" name="email" value={email} />
        <Link
          className="flex items-center gap-1.5 py-2 text-gray-11 hover:underline"
          href={{ pathname: "/auth", query: { redirect: lastPath } }}
        >
          <ArrowLeftIcon className="size-4" /> {t("back")}
        </Link>
        <Button
          variant="ghost"
          type="submit"
          size="3"
          loading={pending}
          disabled={submitted}
        >
          {t("resend")}
        </Button>
        {!pending && !error && resend.result === "success" && (
          <p className="col-span-2 text-green-11" role="status">
            {t("sent")}
          </p>
        )}
        {resend.result === "error" && (
          <div className="col-span-2">
            <ErrorAlert code="Default" />
          </div>
        )}
      </form>
    </>
  );
};

export default VerifyForm;
