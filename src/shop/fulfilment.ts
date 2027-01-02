import { can } from "@/lib/acl";
import { auth } from "@/auth";
import getDb from "@/db";
import { findOrder } from "./orders";
import { flush } from "./mail";
import {
  cancelOrder,
  changeStatus,
  togglePhotoHold,
  undoStatus,
} from "./lifecycle";
import { statusMailId, type Status } from "./sequence";

const staff = async () => can((await auth())?.user, "backOffice");

export async function cancelJob(id: string, revision: number, message: string) {
  if (!(await staff())) return false;
  const changed = await cancelOrder(
    getDb().$client,
    id,
    revision,
    message.trim(),
  );
  if (changed) await flush(id);
  return changed;
}

export async function setHold(id: string, expected: boolean) {
  if (!(await staff())) return false;
  const result = await togglePhotoHold(getDb().$client, id, expected);
  return result.meta.changes === 1;
}

// The caller supplies the last reply actually shown to the person making
// this decision. Never infer that boundary from the current conversation.
export async function resolveThrough(id: string, latest: string) {
  if (!(await staff())) return false;
  const result = await getDb()
    .$client.prepare(
      `UPDATE orderReply SET reviewed=? WHERE orderId=? AND body IS NOT NULL AND reviewed IS NULL
      AND rowid<=(SELECT rowid FROM orderReply WHERE orderId=? AND id=? AND body IS NOT NULL)`,
    )
    .bind(new Date().toISOString(), id, id, latest)
    .run();
  return result.meta.changes > 0;
}

export async function advanceJob(
  id: string,
  revision: number,
  status: Status,
  note: string,
  options: {
    seenThrough?: string | null;
    messageId?: string;
    /** Lets staff take the new status back before its email leaves. */
    undoable?: boolean;
  } = {},
) {
  if (!(await staff())) return false;
  const order = await findOrder(id);
  if (!order || order.revision !== revision) return false;
  const text = note.trim();
  if (
    !(await changeStatus(
      getDb().$client,
      order,
      status,
      text,
      Date.now(),
      options.undoable && status !== order.status
        ? statusMailId(order.status, crypto.randomUUID())
        : options.messageId,
    ))
  )
    return false;
  if (options.seenThrough && text)
    await resolveThrough(id, options.seenThrough);
  // A message can't overtake a status email that still waits for an undo, so
  // both leave now.
  await flush(id, undefined, status === order.status);
  return { status, revision: revision + 1 };
}

export async function undoJob(id: string, mailId: string) {
  if (!(await staff())) return false;
  return undoStatus(getDb().$client, id, mailId);
}
