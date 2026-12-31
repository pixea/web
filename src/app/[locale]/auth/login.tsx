"use client";

import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { Field } from "@/components/shop/field";
import { sendCodeAction } from "./actions";
import GoogleButton from "./google-button";
import ErrorAlert from "./error-alert";
import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { destination } from "./destination";
import { ActionState } from "@/lib/utils";

const LogIn = ({ email, google }: { email?: string; google?: string }) => {
  const t = useTranslations("Auth");
  const reminders = useTranslations("Reminders");
  const [state, formAction, pending] = useActionState(
    sendCodeAction,
    {} as ActionState,
  );
  const params = useSearchParams();
  const redirectUrl = destination(params.get("redirect"), useLocale());
  const editing = /^\/(en\/order|sk\/objednavka)([/?]|$)/.test(redirectUrl);
  const receipt = /^\/(en\/receipt|sk\/potvrdenie)\//.test(redirectUrl);

  const recovery = receipt && params.get("error") === "OrderLink";
  let title = t("title");
  let hint = google ? t("access") : t("description");
  if (recovery) {
    title = t("orderLink.title");
    hint = t("orderLink.recover");
  } else if (receipt) {
    hint = t("view");
  } else if (editing) {
    hint += " " + t("resume");
  }

  return (
    <>
      <h1>{title}</h1>
      <p>{hint}</p>

      {state.result === "error" ? (
        <ErrorAlert
          code={state.message === "invalidEmail" ? "InvalidEmail" : "Default"}
        />
      ) : (
        !recovery && <ErrorAlert />
      )}

      <form action={formAction}>
        <input type="hidden" name="lastPath" value={redirectUrl || ""} />

        <Field
          label={t("email")}
          type="email"
          name="email"
          defaultValue={email}
          autoComplete="email"
          required
        />

        <button
          type="submit"
          className="btn btn-main mt-4 w-full"
          disabled={pending}
          aria-busy={pending}
        >
          {t("continue")}
        </button>
      </form>
      {google && <GoogleButton client={google} path={redirectUrl} />}
      <p className="text-sm text-[var(--muted)]">{reminders("signUp")}</p>
      {editing && (
        <a
          className="text-link gap-1.5 justify-self-start !text-[var(--muted)]"
          href={redirectUrl}
        >
          <ArrowLeftIcon aria-hidden className="size-4" /> {t("backToOrder")}
        </a>
      )}
    </>
  );
};

export default LogIn;
