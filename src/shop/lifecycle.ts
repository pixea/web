import { cancellationId } from "./outbox.ts";
import { nextStatuses, type Status } from "./sequence.ts";

const day = 86400000;
const noCorrection = `NOT EXISTS (SELECT 1 FROM orderCorrection c
  WHERE c.orderId="order".id AND c.submittedAt IS NULL)`;

async function notifyChange(
  db: D1Database,
  write: D1PreparedStatement,
  id: string,
  messageId: string,
  note: string,
  now: number,
) {
  if (note.length > 2000) return false;
  const [changed] = await db.batch([
    write,
    db
      .prepare(
        `INSERT INTO outbox (id,orderId,staff,status,revision,note,created)
      SELECT ?,id,0,status,revision,?,? FROM "order" WHERE id=? AND changes()=1`,
      )
      .bind(messageId, note || null, new Date(now).toISOString(), id),
  ]);
  return changed.meta.changes === 1;
}

export async function changeStatus(
  db: D1Database,
  order: { id: string; revision: number; status: Status },
  status: Status,
  note: string,
  now = Date.now(),
  messageId: string = crypto.randomUUID(),
) {
  const { id, revision, status: previous } = order;
  if (
    !nextStatuses(previous, false).includes(status) ||
    (!note && previous === status)
  )
    return false;
  // A correction can be requested without bumping the order revision.
  const delivering = previous !== "delivered" && status === "delivered";
  const write = db
    .prepare(
      `UPDATE "order" SET photoExpires=CASE WHEN ? THEN ? ELSE photoExpires END,
    status=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND status=? AND cancelledAt IS NULL
    AND (?=0 OR ${noCorrection})`,
    )
    .bind(
      Number(delivering),
      now + 60 * day,
      status,
      new Date(now).toISOString(),
      id,
      revision,
      previous,
      Number(delivering),
    );
  return notifyChange(
    db,
    write,
    id,
    (previous === "delivered" ? "note-" : "") + messageId,
    note,
    now,
  );
}

export async function cancelOrder(
  db: D1Database,
  id: string,
  revision: number,
  message: string,
  now = Date.now(),
) {
  const write = db
    .prepare(
      `UPDATE "order" SET cancelledAt=?,photoExpires=?,revision=revision+1
      WHERE id=? AND revision=? AND status='new' AND paid=0 AND cancelledAt IS NULL AND ${noCorrection}`,
    )
    .bind(now, now + 14 * day, id, revision);
  return notifyChange(db, write, id, cancellationId(id), message, now);
}

export async function togglePhotoHold(
  db: D1Database,
  id: string,
  held: boolean,
  now = Date.now(),
) {
  return db
    .prepare(
      `UPDATE "order" SET photoHold=1-photoHold WHERE id=? AND photoHold=? AND (photoExpires IS NULL OR photoExpires>? OR photoHold=1)`,
    )
    .bind(id, Number(held), now - 7 * day)
    .run();
}
