"use server";
import { sequence } from "./sequence";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { cancellationId, flush } from "@/shop/mail";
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
  if (message.length > 2000) return;
  const now = new Date().getTime();
  const db = getDb().$client;
  const [changed] = await db.batch([
    db
      .prepare(
        `UPDATE "order" SET cancelledAt=?,photoExpires=?,revision=revision+1
      WHERE id=? AND revision=? AND status='new' AND paid=0 AND cancelledAt IS NULL
      AND NOT EXISTS(SELECT 1 FROM orderCorrection WHERE orderId=? AND submittedAt IS NULL)`,
      )
      .bind(now, now + 14 * 86400000, id, revision, id),
    db
      .prepare(
        `INSERT INTO outbox(id,orderId,staff,status,revision,note,created)
          SELECT ?,id,0,status,revision,?,? FROM "order" WHERE id=? AND changes()=1`,
      )
      .bind(
        cancellationId(id),
        message || null,
        new Date(now).toISOString(),
        id,
      ),
  ]);
  if (changed.meta.changes) await flush(id);
  revalidatePath("/[locale]/orders", "layout");
}
export async function holdOrder(id: string, photoHold: boolean) {
  if ((await auth())?.user.role !== "admin") return;
  await getDb()
    .$client.prepare(
      `UPDATE "order" SET photoHold=1-photoHold WHERE id=? AND photoHold=? AND (photoExpires IS NULL OR photoExpires>? OR photoHold=1)`,
    )
    .bind(id, Number(photoHold), new Date().getTime() - 7 * 86400000)
    .run();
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
  if (
    !order ||
    !status ||
    order.revision !== revision ||
    order.cancelledAt ||
    note.length > 2000
  )
    return;
  if (
    sequence.indexOf(status) < sequence.indexOf(order.status) ||
    (!note && status === order.status)
  )
    return;
  const db = getDb().$client;
  const replying = order.status === "delivered";
  const now = new Date().toISOString();
  const [changed] = await db.batch([
    db
      .prepare(
        `UPDATE "order" SET photoExpires=CASE WHEN status!='delivered' AND ?='delivered' THEN ? ELSE photoExpires END,status=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND cancelledAt IS NULL`,
      )
      .bind(status, Date.now() + 60 * 86400000, status, now, id, revision),
    db
      .prepare(
        `INSERT INTO outbox (id,orderId,staff,status,revision,note,created)
      SELECT ?,id,0,status,revision,?,? FROM "order" WHERE id=? AND changes()=1`,
      )
      .bind(
        (replying ? "note-" : "") + crypto.randomUUID(),
        note || null,
        now,
        id,
      ),
  ]);
  if (changed.meta.changes) {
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
