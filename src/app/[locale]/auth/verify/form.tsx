"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field } from "@/components/shop/field";

const VerifyForm = ({
  email,
  lastPath,
}: {
  email?: string;
  lastPath?: string;
}) => {
  const t = useTranslations("AuthVerify");
  // We produce a redirect on submit so can just keep it in loading state
  const [submitted, setSubmitted] = useState(false);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();

        setSubmitted(true);

        const formData = new FormData(event.target as HTMLFormElement);

        const redirectUrl = lastPath || "/order";

        const tokenInput = formData.get("token") as string;
        const email = formData.get("email") as string;

        if (typeof tokenInput !== "string" || typeof email !== "string") {
          throw new Error("Missing required properties");
        }

        const token = tokenInput.toUpperCase().replaceAll(/[^A-Z0-9]/g, "");

        // We are simulating real redirect to match email link click
        const path = `/api/auth/callback/resend?callbackUrl=${redirectUrl}&token=${token}&email=${email}`;
        window.location.href = path;
      }}
    >
      <input type="hidden" name="email" value={email} />
      <Field
        label={t("enterCode")}
        name="token"
        required
        minLength={8}
        autoComplete="one-time-code"
        className="font-semibold uppercase tracking-wider"
      />
      <button type="submit" className="btn btn-main" disabled={submitted}>
        {t("continue")}
      </button>
    </form>
  );
};

export default VerifyForm;
