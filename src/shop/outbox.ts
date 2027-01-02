import type { ErrorResponse } from "resend";
import type { outbox } from "@/db/schema";
import { undoMs, type Status } from "./sequence.ts";

export type Message = Pick<
  typeof outbox.$inferSelect,
  "id" | "revision" | "status" | "note" | "subject" | "locale"
>;

export const cancellationId = (orderId: string) => "cancelled-" + orderId;

export const leaseMs = 120_000;
export const firstAttemptDelay = 5 * 60_000;
// Allow a full lease for the last request before Resend forgets the key.
const retryMs = 24 * 3_600_000 - leaseMs;
const pending = `FROM outbox q JOIN "order" o ON o.id=q.orderId
  WHERE q.orderId=? AND q.sent IS NULL AND o.snapshot IS NOT NULL
    AND o.reference IS NOT NULL AND o.total IS NOT NULL
    AND (o.cancelledAt IS NULL OR q.id='cancelled-'||o.id OR q.id LIKE 'invoice-%')`;
const orderHead = `SELECT q.id ${pending} AND q.staff=? ORDER BY q.revision,q.rowid LIMIT 1`;

const held = `(q.id LIKE 'status-%' AND q.payload IS NULL AND q.tried IS NULL AND q.created>?)`;
export const undoCutoff = (now: number) => new Date(now - undoMs).toISOString();

export type Queued = {
  id: string;
  orderId: string | null;
  reference: string | null;
  recipient: string | null;
  staff: number;
  status: Status | null;
  revision: number;
  subject: string | null;
  note: string | null;
  created: string | null;
  tried: string | null;
  firstAttemptAt: number | null;
  state: "held" | "sending" | "behind" | "failed" | "check" | "waiting";
};

/**
 * Every email that has not left yet, with who it is for and why it waits.
 * Limited to one order or one single email when its id is given.
 */
export async function queuedMail(db: D1Database, scope?: string, limit = 100) {
  const now = Date.now();
  const [from, to, lease] = limits(now);
  const attempt = `CASE WHEN json_valid(payload) THEN json_extract(payload,'$.firstAttemptAt') END`;
  const single = !!scope && queue(scope).table === "directMail";
  const own = scope ? [scope] : [];
  const orders = `SELECT q.id,q.orderId,o.reference,CASE WHEN q.staff THEN NULL ELSE o.email END recipient,
      q.staff,q.status,q.revision,q.subject,q.note,coalesce(q.created,o.created) created,q.tried,q.lease,
      ${held} held,${retryable} retryable,${attempt} firstAttemptAt,
      row_number() OVER (PARTITION BY q.orderId,q.staff ORDER BY q.revision,q.rowid) position
    FROM outbox q JOIN "order" o ON o.id=q.orderId
    WHERE q.sent IS NULL AND o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL
      AND (o.cancelledAt IS NULL OR q.id='cancelled-'||o.id OR q.id LIKE 'invoice-%')
      ${scope ? "AND q.orderId=?" : ""}`;
  const singles = `SELECT id,NULL orderId,NULL reference,recipient,0 staff,NULL status,0 revision,
      subject,note,created,tried,lease,0 held,${retryable} retryable,${attempt} firstAttemptAt,1 position
    FROM directMail WHERE sent IS NULL ${scope ? "AND id=?" : ""}`;
  const parts = [
    ...(single ? [] : [{ sql: orders, params: [undoCutoff(now), from, to] }]),
    ...(scope && !single ? [] : [{ sql: singles, params: [from, to] }]),
  ];
  const { results } = await db
    .prepare(
      `SELECT id,orderId,reference,recipient,staff,status,revision,subject,note,created,tried,firstAttemptAt,
        CASE WHEN position>1 THEN 'behind'
          WHEN lease IS NOT NULL AND tried>=? THEN 'sending'
          WHEN held THEN 'held'
          WHEN NOT retryable THEN 'check'
          WHEN tried IS NOT NULL THEN 'failed'
          ELSE 'waiting' END state
      FROM (${parts.map(({ sql }) => sql).join(" UNION ALL ")})
      ORDER BY created,id LIMIT ?`,
    )
    .bind(lease, ...parts.flatMap(({ params }) => [...params, ...own]), limit)
    .all<Queued>();
  return results;
}

// Recover only queue heads that never reached the provider. A persisted payload
// may have been accepted even if the Worker never received the response.
export async function abandonedMail(db: D1Database, now: number) {
  const { results } = await db
    .prepare(
      `SELECT q.orderId,q.id,q.staff
    FROM outbox q JOIN "order" o ON o.id=q.orderId
    WHERE q.sent IS NULL AND q.payload IS NULL AND q.id NOT LIKE 'invoice-%'
      AND coalesce(q.tried,q.created,o.created)<=?
      AND o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL
      AND (o.cancelledAt IS NULL OR q.id='cancelled-'||o.id)
      AND NOT EXISTS (SELECT 1 FROM outbox prev WHERE prev.orderId=q.orderId
        AND prev.staff=q.staff AND prev.sent IS NULL
        AND (o.cancelledAt IS NULL OR prev.id='cancelled-'||o.id OR prev.id LIKE 'invoice-%')
        AND (prev.revision,prev.rowid)<(q.revision,q.rowid))
    ORDER BY coalesce(q.tried,q.created,o.created),q.rowid LIMIT 8`,
    )
    .bind(new Date(now - firstAttemptDelay).toISOString())
    .all<{ orderId: string; id: string; staff: number }>();
  return results;
}

export function queue(id: string) {
  return id.startsWith("direct-")
    ? {
        table: "directMail",
        head: "SELECT id FROM directMail WHERE id=? AND ?=0 AND sent IS NULL",
        columns: "0 AS revision, 'new' AS status",
      }
    : { table: "outbox", head: orderHead, columns: "revision,status" };
}

// A missing timestamp on a legacy payload is ambiguous. Explicit null means
// the provider rejected the very first request before accepting the message.
const retryable = `CASE
  WHEN payload IS NULL THEN 1
  WHEN json_valid(payload) THEN CASE
    WHEN json_type(payload,'$.firstAttemptAt')='null' THEN 1
    WHEN json_type(payload,'$.firstAttemptAt')='integer'
      THEN json_extract(payload,'$.firstAttemptAt') BETWEEN ? AND ?
    ELSE 0 END
  ELSE 0 END`;

function limits(now: number) {
  return [now - retryMs + 1, now, new Date(now - leaseMs).toISOString()];
}

export type Pending = {
  id: string;
  staff: number;
  tried: string | null;
  firstAttemptAt: number | null;
  count: number;
  retryable: number;
  busy: number;
};

export async function pendingMail(db: D1Database, orderId: string) {
  const direct = queue(orderId).table === "directMail";
  const { results } = await db
    .prepare(
      `SELECT * FROM (
        SELECT q.id,q.staff,q.tried,${retryable} AS retryable,
          CASE WHEN json_valid(q.payload)
            THEN json_extract(q.payload,'$.firstAttemptAt') END AS firstAttemptAt,
          q.lease IS NOT NULL AND q.tried>=? AS busy,
          count(*) OVER (PARTITION BY q.staff) AS count,
          row_number() OVER (PARTITION BY q.staff ORDER BY q.revision,q.rowid) AS position
        ${
          direct
            ? "FROM (SELECT rowid, *, 0 AS staff, 0 AS revision FROM directMail WHERE id=? AND sent IS NULL) q"
            : pending
        }
      ) WHERE position=1`,
    )
    .bind(...limits(Date.now()), orderId)
    .all<Pending>();
  return results;
}

export async function reconcile(
  db: D1Database,
  orderId: string,
  message: Pick<Pending, "id" | "staff" | "tried">,
  accepted: boolean,
) {
  const now = Date.now();
  const { table, head } = queue(orderId);
  const result = await db
    .prepare(
      `UPDATE ${table} SET sent=?,payload=NULL,lease=NULL,tag=NULL
       WHERE id=? AND tried IS ? AND id=(${head})
         AND NOT (${retryable}) AND (lease IS NULL OR tried<?)`,
    )
    .bind(
      accepted ? new Date(now).toISOString() : null,
      message.id,
      message.tried,
      orderId,
      message.staff,
      ...limits(now),
    )
    .run();
  return result.meta.changes === 1;
}

function rejected(error: ErrorResponse) {
  return (
    error.statusCode !== null &&
    [400, 401, 403, 413, 422, 429].includes(error.statusCode) &&
    [
      "validation_error",
      "missing_api_key",
      "invalid_api_key",
      "restricted_api_key",
      "invalid_from_address",
      "invalid_attachment",
      "invalid_permission",
      "rate_limit_exceeded",
      "monthly_quota_exceeded",
      "daily_quota_exceeded",
    ].includes(error.name)
  );
}

export async function deliver<T>(
  db: D1Database,
  orderId: string,
  staff: boolean,
  compose: (event: Message) => Promise<T>,
  send: (
    payload: T,
    key: string,
  ) => Promise<{
    data: { id: string } | null;
    error: ErrorResponse | null;
  }>,
  onlyId?: string,
  firstOnly = false,
  force = false,
) {
  const { table, head, columns } = queue(orderId);
  while (true) {
    const lease = crypto.randomUUID();
    const now = Date.now();
    const row = await db
      .prepare(
        `UPDATE ${table} SET lease=?,tried=? WHERE id=(${head})
          AND (${retryable}) AND (lease IS NULL OR tried<?) AND id=coalesce(?,id)
          AND (${force ? "1 OR" : ""} NOT (id LIKE 'status-%' AND payload IS NULL AND tried IS NULL AND created>?))
          ${firstOnly ? "AND payload IS NULL" : ""}
          RETURNING id,${columns},note,subject,locale,payload,tag`,
      )
      .bind(
        lease,
        new Date(now).toISOString(),
        orderId,
        Number(staff),
        ...limits(now),
        onlyId ?? null,
        undoCutoff(now),
      )
      .first<Message & { payload: string | null; tag: string | null }>();
    if (!row) return;

    try {
      const tag = row.payload ? row.tag : crypto.randomUUID();
      const { firstAttemptAt, ...payload } = row.payload
        ? JSON.parse(row.payload)
        : { ...(await compose(row)), tags: [{ name: "pixea", value: tag }] };
      const ready = await db
        .prepare(
          `UPDATE ${table} SET payload=?,tag=?,subject=coalesce(subject,?) WHERE id=? AND lease=? AND id=(${head})`,
        )
        .bind(
          JSON.stringify({ ...payload, firstAttemptAt: firstAttemptAt ?? now }),
          tag,
          payload.subject ?? null,
          row.id,
          lease,
          orderId,
          Number(staff),
        )
        .run();
      if (!ready.meta.changes) throw Error("No longer pending");
      const expired = Date.now() >= now + leaseMs / 2;
      const result = expired ? null : await send(payload, row.id);
      if (result?.error || !result?.data?.id) {
        // A later rejection cannot rule out an earlier accepted request.
        if (
          firstAttemptAt == null &&
          (expired || (result?.error && rejected(result.error)))
        )
          await db
            .prepare(
              `UPDATE ${table} SET payload=json_set(payload,'$.firstAttemptAt',NULL) WHERE id=? AND lease=?`,
            )
            .bind(row.id, lease)
            .run();
        throw Error("Pending delivery");
      }
      await db
        .prepare(
          `UPDATE ${table} SET sent=?,providerId=?,lease=NULL,payload=NULL WHERE id=? AND lease=?`,
        )
        .bind(new Date().toISOString(), result.data.id, row.id, lease)
        .run();
      if (onlyId) return;
    } catch {
      await db
        .prepare(`UPDATE ${table} SET lease=NULL WHERE id=? AND lease=?`)
        .bind(row.id, lease)
        .run();
      return;
    }
  }
}
