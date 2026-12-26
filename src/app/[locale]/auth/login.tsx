"use client";

import { Button, Heading, Text, TextField } from "@radix-ui/themes";

import { sendCodeAction } from "./actions";
import ErrorAlert from "./error-alert";
import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { destination } from "./destination";
import { ActionState } from "@/lib/utils";

const LogIn = ({ email }: { email?: string }) => {
  const t = useTranslations("Auth");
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
      <Heading as="h1" size="8" className="tracking-tight">
        {t("title")}
      </Heading>

      <Text color="gray" size="4">
        {t(editing ? "savePrint" : receipt ? "view" : "description")}
      </Text>

      <ErrorAlert
        code={
          state.result === "error"
            ? state.message === "invalidEmail"
              ? "InvalidEmail"
              : "Default"
            : undefined
        }
      />

      <form action={formAction}>
        <input type="hidden" name="lastPath" value={redirectUrl || ""} />

        <label
          htmlFor="login-email"
          className="mb-1.5 block text-sm font-medium"
        >
          {t("email")}
        </label>
        <TextField.Root
          id="login-email"
          size="3"
          type="email"
          name="email"
          defaultValue={email}
          autoComplete="email"
          required
        />

        <Button
          size="3"
          type="submit"
          variant="solid"
          className="w-full mt-4 min-h-11"
          loading={pending}
        >
          {t("continue")}
        </Button>
      </form>
      {editing && (
        <a
          className="text-blue-11 underline underline-offset-4 justify-self-center py-2"
          href={redirectUrl}
        >
          {t("guest")}
        </a>
      )}
    </>
  );
};

export default LogIn;
