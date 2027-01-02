"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { hasSharedCart } from "@/db/cart";
import { users } from "@/db/schema";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { can } from "@/lib/acl";
import { handOver } from "./handover";
import { send } from "./messages";

/** Gives the customer the prepared cart and tells them about it. */
export async function handOverCart(
  customer: string,
  locale: Locales,
): Promise<"sent" | "unsent" | "empty" | "busy" | "invalid"> {
  const user = (await auth())?.user;
  if (
    !can(user, "backOffice") ||
    !user.id ||
    typeof customer !== "string" ||
    (locale !== "sk" && locale !== "en") ||
    (await hasSharedCart())
  )
    return "invalid";
  const account = await getDb().query.users.findFirst({
    where: eq(users.id, customer),
    columns: { email: true },
  });
  if (!account?.email) return "invalid";
  const result = await handOver(getDb().$client, user.id, customer, locale);
  revalidatePath("/[locale]", "layout");
  if (result !== "done") return result;
  const sk = locale === "sk";
  const link =
    (process.env.PIXEA_MAIL_ORIGIN ?? "https://pixea.sk") +
    getPathname({ locale, href: "/order" });
  const mail = await send({
    nonce: crypto.randomUUID(),
    orderId: null,
    email: account.email,
    locale,
    subject: sk
      ? "Pripravili sme vám objednávku"
      : "Your order is ready to check",
    body: sk
      ? `Dobrý deň, podľa dohody sme vám pripravili košík. Prihláste sa týmto e-mailom, skontrolujte ho a objednávku dokončite: ${link}`
      : `Hello, as agreed we’ve prepared a cart for you. Sign in with this email address, check it and place the order: ${link}`,
  }).catch(() => "invalid" as const);
  return mail === "sent" || mail === "pending" ? "sent" : "unsent";
}
