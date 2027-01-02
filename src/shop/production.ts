"use server";
import { can } from "@/lib/acl";
import { sequence } from "./sequence";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import {
  advanceJob,
  cancelJob,
  resolveThrough,
  setHold,
  undoJob,
} from "./fulfilment";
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
  if (!status) return false;
  const changed = await advanceJob(
    id,
    revision,
    status,
    String(form.get("note") ?? ""),
    { seenThrough: latest, undoable: true },
  );
  revalidatePath("/[locale]/orders", "layout");
  return !!changed;
}

/** Moves several orders one step further. Each one keeps its own email and
 *  its own way back. Returns how many have moved. */
export async function advanceMany(
  orders: { id: string; revision: number }[],
  from: string,
  to: string,
) {
  const step = sequence.findIndex((status) => status === from);
  const status = sequence[step + 1];
  if (
    step < 0 ||
    status !== to ||
    !Array.isArray(orders) ||
    orders.length > 100 ||
    orders.some(
      (order) =>
        typeof order?.id !== "string" || !Number.isSafeInteger(order.revision),
    )
  )
    return 0;
  let moved = 0;
  for (const { id, revision } of orders)
    if (await advanceJob(id, revision, status, "", { undoable: true })) moved++;
  revalidatePath("/[locale]/orders", "layout");
  return moved;
}

/** Takes back the latest status before the customer hears about it. */
export async function undo(id: string, mailId: string) {
  const undone = typeof mailId === "string" && (await undoJob(id, mailId));
  revalidatePath("/[locale]/orders", "layout");
  return undone;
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
  return deliverQueue(id, false);
}

/** Also sends a status email that would otherwise wait for a possible undo. */
export async function sendNow(id: string) {
  return deliverQueue(id, true);
}

async function deliverQueue(id: string, force: boolean) {
  if (!can((await auth())?.user, "backOffice")) return "forbidden";
  await flush(id, undefined, force);
  const left = await pendingMail(getDb().$client, id);
  revalidatePath("/[locale]/orders", "layout");
  // Sending right away is about the customer, not our own alert.
  return left.some((mail) => !force || !mail.staff) ? "pending" : "sent";
}

export async function resolve(
  id: string,
  message: Pick<Pending, "id" | "staff" | "tried">,
  form: FormData,
) {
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
