"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { send } from "./messages";
import { reminderFor } from "./payments";

/** Asks a customer who chose a transfer to pay. */
export async function remindPayment(orderId: string) {
  if (!can((await auth())?.user, "backOffice") || typeof orderId !== "string")
    return "invalid";
  const message = await reminderFor(getDb().$client, orderId, Date.now());
  if (!message) return "changed";
  const result = await send(message);
  revalidatePath("/[locale]/orders/payments", "page");
  return result;
}
