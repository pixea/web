import { EmailUserConfig } from "next-auth/providers";
import { randomBytes } from "node:crypto";
import { CrockfordBase32 } from "crockford-base32";
import { getLocale } from "next-intl/server";

import { Locales } from "@/i18n/locales";

import { getShop } from "@/db/shop";

import { getResend } from ".";
import { attached, code, imprint, letter, text } from "./template";
import messages from "../../messages";

const from = "Pixea <no-reply@pixea.sk>";

export const resendConfig: EmailUserConfig = {
  from,
  generateVerificationToken: () => CrockfordBase32.encode(randomBytes(5)),
  maxAge: 60 * 60 * 1,
  sendVerificationRequest: async (params) => {
    const locale = (await getLocale()) as Locales;

    const shop = await getShop();
    const t = messages[locale].VerificationEmail;
    const title = t.subject;
    const subject =
      process.env.PIXEA_ENVIRONMENT === "preview"
        ? `[Preview] ${title}`
        : title;

    const { identifier: to, token } = params;

    const shown = token.slice(0, 4) + "-" + token.slice(4);

    const res = await getResend().emails.send({
      from,
      to,
      replyTo: `Pixea <${shop.email}>`,
      subject,
      html: letter({
        locale,
        shop,
        title: t.title,
        preview: t.preview,
        content: text(t.description) + code(shown),
        footer: t.warning,
      }),
      text: [
        t.title,
        t.description,
        shown,
        t.warning,
        imprint(locale, shop).join("\n"),
      ].join("\n\n"),
      attachments: attached,
    });

    if (res.error)
      throw new Error("Resend error: " + JSON.stringify(res.error));
  },
};
