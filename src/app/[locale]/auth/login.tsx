"use client";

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
  const device = useTranslations("Phone");
  const [state, formAction, pending] = useActionState(
    sendCodeAction,
    {} as ActionState,
  );
  const params = useSearchParams();
  const redirectUrl = destination(params.get("redirect"), useLocale());
  const editing = /^\/(en\/order|sk\/objednavka)([/?]|$)/.test(redirectUrl);
  const receipt = /^\/(en\/receipt|sk\/potvrdenie)\//.test(redirectUrl);

  return (
    <>
      <h1>{editing ? (google ? t("resume") : device("email")) : t("title")}</h1>

      <p>
        {google
          ? t(editing ? "resumeHint" : receipt ? "view" : "access")
          : t(editing ? "savePrint" : receipt ? "view" : "description")}
      </p>

      <ErrorAlert
        code={
          state.result === "error"
            ? state.message === "invalidEmail"
              ? "InvalidEmail"
              : "Default"
            : undefined
        }
      />

      {google && <GoogleButton client={google} path={redirectUrl} />}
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
      {editing && (
        <a className="text-link justify-self-center" href={redirectUrl}>
          {t("guest")}
        </a>
      )}
    </>
  );
};

export default LogIn;
