"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { headers } from "next/headers";
import { z } from "zod";
import { getResend } from "@/emails";
import { attached, letter, link, quote } from "@/emails/template";
import { getShop } from "@/db/shop";

const inquiry = z.object({
  email: z.email().max(254),
  order: z.string().regex(/^\d{0,10}$/),
  message: z.string().trim().min(1).max(3000),
  id: z.uuidv4(),
});

export async function sendInquiry(data: FormData) {
  const result = inquiry.safeParse(Object.fromEntries(data));
  if (!result.success) return "invalid";
  if (process.env.PIXEA_ENVIRONMENT !== "production") return "preview";

  const { email, order, message, id } = result.data;
  try {
    const { CONTACT_LIMIT } = getCloudflareContext().env;
    if (!CONTACT_LIMIT) return "failed";
    const ip = (await headers()).get("cf-connecting-ip") ?? "local";
    const limit = await CONTACT_LIMIT.limit({ key: ip });
    if (!limit.success) return "limited";
    const shop = await getShop();
    const title = order ? "Otázka k objednávke " + order : "Kontakt";
    const { data: sent } = await getResend().emails.send(
      {
        from: "Pixea <no-reply@pixea.sk>",
        to: shop.email,
        replyTo: email,
        subject: "Pixea · " + title,
        text: email + "\n\n" + message,
        html: letter({
          locale: "sk",
          shop,
          title,
          preview: email,
          content: link(email, "mailto:" + email) + quote(message),
          footer: "Zákazníkovi odpíšete priamo odpoveďou na tento e-mail.",
        }),
        attachments: attached,
      },
      { idempotencyKey: "contact-" + id },
    );
    return sent?.id ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
