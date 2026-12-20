import { EmailUserConfig } from "next-auth/providers";
import { randomBytes } from "node:crypto";
import { CrockfordBase32 } from "crockford-base32";
import { getLocale } from "next-intl/server";
import { render } from "@react-email/render";

import { Locales } from "@/i18n/locales";

import VerificationEmail from "../../emails/verification";
import { deliver, from } from ".";
import messages from "../../messages";

export const resendConfig: EmailUserConfig = {
  from,
  generateVerificationToken: () => CrockfordBase32.encode(randomBytes(5)),
  maxAge: 60 * 60 * 1,
  sendVerificationRequest: async (params) => {
    const locale = (await getLocale()) as Locales;

    const subject = messages[locale].VerificationEmail.subject;

    const { identifier: to, token } = params;

    const emailJSX = VerificationEmail({ code: token, locale });

    await deliver(
      to,
      subject,
      await render(emailJSX),
      await render(emailJSX, { plainText: true }),
    );
  },
};
