import { cancellationId } from "./outbox.ts";
import { nextStatuses, previousStatus, type Status } from "./sequence.ts";

const day = 86400000;
// Once work starts, the estimate counts as used. Staff only correct what differs.
const writtenOff = `(SELECT CASE WHEN count(*) THEN json_group_array(json(value)) END FROM (
  SELECT value FROM json_each(coalesce("order".materialActuals,'[]'))
  UNION ALL
  SELECT e.value FROM json_each(coalesce("order".materialEstimates,'[]')) e
  WHERE NOT EXISTS (SELECT 1 FROM json_each(coalesce("order".materialActuals,'[]')) a
    WHERE json_extract(a.value,'$.itemId')=json_extract(e.value,'$.itemId'))))`;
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
    materialActuals=CASE WHEN ? THEN ${writtenOff} ELSE materialActuals END,
    status=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND status=? AND cancelledAt IS NULL
    AND (?=0 OR ${noCorrection})`,
    )
    .bind(
      Number(delivering),
      now + 60 * day,
      Number(status !== "new"),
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

/** Takes back the latest status while its email has not been touched. */
export async function undoStatus(
  db: D1Database,
  id: string,
  mailId: string,
  now = Date.now(),
) {
  const previous = previousStatus(mailId);
  if (!previous) return false;
  const [, changed] = await db.batch([
    db
      .prepare(
        `DELETE FROM outbox WHERE id=? AND orderId=? AND sent IS NULL
        AND tried IS NULL AND payload IS NULL AND lease IS NULL
        AND EXISTS (SELECT 1 FROM "order" o WHERE o.id=outbox.orderId
          AND o.revision=outbox.revision AND o.status=outbox.status AND o.cancelledAt IS NULL)
        AND NOT (status='delivered' AND EXISTS (SELECT 1 FROM feedback f WHERE f.orderId=outbox.orderId))`,
      )
      .bind(mailId, id),
    db
      .prepare(
        `UPDATE "order" SET status=?,revision=revision+1,updated=?,
        photoExpires=CASE WHEN status='delivered' THEN NULL ELSE photoExpires END,
        materialActuals=CASE WHEN ?='new' AND materialActuals=materialEstimates THEN NULL ELSE materialActuals END
        WHERE id=? AND changes()=1`,
      )
      .bind(previous, new Date(now).toISOString(), previous, id),
  ]);
  return changed.meta.changes === 1;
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
