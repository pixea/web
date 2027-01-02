"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { send } from "./messages";
import { pollFio } from "./fio";
import { runInvoices } from "./invoices/run";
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

/** Reads the bank account now instead of at the next regular check. */
export async function readBank(): Promise<"read" | "busy" | "off" | "failed"> {
  if (!can((await auth())?.user, "backOffice")) return "failed";
  const env = {
    ...process.env,
    ...getCloudflareContext().env,
    DB: getDb().$client,
  } as Parameters<typeof pollFio>[0];
  const result = await pollFio(env, Date.now(), fetch, true);
  if (result === "synced")
    await runInvoices(env as Parameters<typeof runInvoices>[0]).catch(() =>
      console.warn("Invoices wait for the next run"),
    );
  revalidatePath("/[locale]/orders/payments", "page");
  return result === "synced" || result === "verified" || result === "idle"
    ? "read"
    : result === "busy" || result === "off"
      ? result
      : "failed";
}
