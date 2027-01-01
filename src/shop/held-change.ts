import getDb from "@/db";
import { sendsMail } from "./mail";
import { queuedMail } from "./outbox";
import { previousStatus, undoMs, type Status } from "./sequence";

export type Held = { id: string; leaves: number; previous: Status };

/** The email about the latest status, while the change can be taken back. */
export async function heldChange(order: {
  id: string;
  revision: number;
}): Promise<Held | undefined> {
  const queued = await queuedMail(getDb().$client, order.id);
  const sends = sendsMail();
  // A site that never sends can always take the latest status back.
  const mail = queued.find(
    (item) =>
      previousStatus(item.id) &&
      item.revision === order.revision &&
      !item.tried &&
      (!sends || Date.parse(item.created ?? "") + undoMs > Date.now()),
  );
  return (
    mail && {
      id: mail.id,
      leaves: Date.parse(mail.created!) + undoMs,
      previous: previousStatus(mail.id)!,
    }
  );
}
