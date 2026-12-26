"use client";

import { Button, TextField } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { resendCodeAction } from "../actions";
import type { ActionState } from "@/lib/utils";
import { useState, useActionState } from "react";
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
        <TextField.Root
          size="3"
          type="text"
          name="token"
          onChange={() => setError(undefined)}
          required
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          aria-label={t("enterCode")}
          aria-invalid={!!error}
          placeholder={t("enterCode")}
          className="[&_input]:uppercase [&_input]:font-medium [&_input]:placeholder:normal-case [&_input]:placeholder:font-normal"
        />
        <ErrorAlert code={error} />
        <Button
          size="3"
          type="submit"
          variant="solid"
          className="w-full mt-4"
          loading={submitted}
        >
          {t("continue")}
        </Button>
      </form>
      <form
        className="text-center"
        action={send}
        onSubmit={() => setError(undefined)}
      >
        <input type="hidden" name="lastPath" value={lastPath} />
        <input type="hidden" name="email" value={email} />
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
          <p className="mt-3" role="status">
            {t("sent")}
          </p>
        )}
        <ErrorAlert code={resend.result === "error" ? "Default" : undefined} />
      </form>
    </>
  );
};

export default VerifyForm;
