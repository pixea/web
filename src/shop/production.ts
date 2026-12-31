"use server";
import { sequence } from "./sequence";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import {
  cancelOrder as recordCancellation,
  changeStatus,
  togglePhotoHold,
} from "./lifecycle";
import { flush } from "@/shop/mail";
import { findOrder } from "@/shop/orders";
import { pendingMail, reconcile, type Pending } from "@/shop/outbox";
import { recoverMail } from "@/shop/accepted-mail";
export async function cancelOrder(
  id: string,
  revision: number,
  form: FormData,
) {
  if ((await auth())?.user.role !== "admin" || form.get("confirmed") !== "yes")
    return;
  const message = String(form.get("message") ?? "").trim();
  if (await recordCancellation(getDb().$client, id, revision, message))
    await flush(id);
  revalidatePath("/[locale]/orders", "layout");
}
export async function holdOrder(id: string, photoHold: boolean) {
  if ((await auth())?.user.role !== "admin") return;
  await togglePhotoHold(getDb().$client, id, photoHold);
  revalidatePath("/[locale]/orders/[id]", "page");
}
function review(id: string, latest: string) {
  return getDb()
    .$client.prepare(
      `UPDATE orderReply SET reviewed=? WHERE orderId=? AND body IS NOT NULL AND reviewed IS NULL
      AND rowid<=(SELECT rowid FROM orderReply WHERE orderId=? AND id=?)`,
    )
    .bind(new Date().toISOString(), id, id, latest);
}

export async function markRead(id: string, latest: string) {
  if ((await auth())?.user.role !== "admin") return;
  await review(id, latest).run();
  revalidatePath("/[locale]/orders", "layout");
}

export async function update(
  id: string,
  revision: number,
  latest: string | null,
  form: FormData,
) {
  if ((await auth())?.user.role !== "admin") return;
  const order = await findOrder(id);
  const note = String(form.get("note") ?? "").trim();
  const status = sequence.find((s) => s === form.get("status"));
  if (!order || !status || order.revision !== revision) return;
  if (await changeStatus(getDb().$client, order, status, note)) {
    if (latest && note) await review(id, latest).run();
    await flush(id);
  }
  revalidatePath("/[locale]/orders", "layout");
}

export async function verify(id: string) {
  if ((await auth())?.user.role !== "admin") return;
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
  if ((await auth())?.user.role !== "admin") return;
  await flush(id);
  revalidatePath("/[locale]/orders", "layout");
}

export async function resolve(id: string, message: Pending, form: FormData) {
  if ((await auth())?.user.role !== "admin") return;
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
