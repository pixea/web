"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { Field } from "@/components/shop/field";
import type { ActionState } from "@/lib/utils";
import { sendCodeAction } from "./actions";
import ErrorAlert from "./error-alert";

// Only email sign-in is set up. Buttons for other providers (social.tsx)
// belong here once src/auth.ts supports them.
export default function LogIn({ email }: { email?: string }) {
  const t = useTranslations("Auth");
  const [state, formAction, pending] = useActionState(
    sendCodeAction,
    {} as ActionState,
  );
  const redirectUrl = useSearchParams().get("redirect");

  return (
    <>
      <h1>{t("title")}</h1>
      <p>{t("description")}</p>
      <ErrorAlert code={state.result === "error" ? "Default" : undefined} />
      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="lastPath" value={redirectUrl || ""} />
        <Field
          label={t("email")}
          type="email"
          name="email"
          autoComplete="email"
          defaultValue={email}
          required
        />
        <button type="submit" className="btn btn-main" disabled={pending}>
          {t("continue")}
        </button>
      </form>
    </>
  );
}
