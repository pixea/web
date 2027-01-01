"use server";
import { can } from "@/lib/acl";
import { sequence } from "./sequence";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { advanceJob, cancelJob, resolveThrough, setHold } from "./fulfilment";
import { flush } from "@/shop/mail";
import { pendingMail, reconcile, type Pending } from "@/shop/outbox";
import { recoverMail } from "@/shop/accepted-mail";
export async function cancelOrder(
  id: string,
  revision: number,
  form: FormData,
) {
  if (form.get("confirmed") !== "yes") return;
  await cancelJob(id, revision, String(form.get("message") ?? ""));
  revalidatePath("/[locale]/orders", "layout");
}
export async function holdOrder(id: string, photoHold: boolean) {
  await setHold(id, photoHold);
  revalidatePath("/[locale]/orders/[id]", "page");
}
export async function markRead(id: string, latest: string) {
  await resolveThrough(id, latest);
  revalidatePath("/[locale]/orders", "layout");
}
export async function update(
  id: string,
  revision: number,
  latest: string | null,
  form: FormData,
) {
  const status = sequence.find((s) => s === form.get("status"));
  if (!status) return;
  await advanceJob(id, revision, status, String(form.get("note") ?? ""), {
    seenThrough: latest,
  });
  revalidatePath("/[locale]/orders", "layout");
}

export async function verify(id: string) {
  if (!can((await auth())?.user, "backOffice")) return;
  const db = getDb().$client;
  const pending = await pendingMail(db, id);
  for (const item of pending) {
    if (item.busy || !item.tried) continue;
    if (await recoverMail(db, id, item.staff)) {
      await flush(id);
      revalidatePath("/[locale]/orders", "layout");
      return;
    }
  }
}

export async function retry(id: string) {
  if (!can((await auth())?.user, "backOffice")) return;
  await flush(id);
  revalidatePath("/[locale]/orders", "layout");
}

export async function resolve(id: string, message: Pending, form: FormData) {
  if (!can((await auth())?.user, "backOffice")) return;
  const result = form.get("provider");
  if (result !== "accepted" && result !== "rejected") return;
  const db = getDb().$client;
  if (
    (await recoverMail(db, id, message.staff)) ||
    (await reconcile(db, id, message, result === "accepted"))
  )
    await flush(id);
  revalidatePath("/[locale]/orders", "layout");
}
