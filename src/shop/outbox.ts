import type { ErrorResponse } from "resend";
import type { outbox } from "@/db/schema";

export type Message = Pick<
  typeof outbox.$inferSelect,
  "id" | "revision" | "status" | "note"
>;

export const cancellationId = (orderId: string) => "cancelled-" + orderId;

const leaseMs = 120_000;
// Allow a full lease for the last request before Resend forgets the key.
const retryMs = 24 * 3_600_000 - leaseMs;
const pending = `FROM outbox q JOIN "order" o ON o.id=q.orderId
  WHERE q.orderId=? AND q.sent IS NULL AND o.snapshot IS NOT NULL
    AND o.reference IS NOT NULL AND o.total IS NOT NULL
    AND (o.cancelledAt IS NULL OR q.id='cancelled-'||o.id)`;
const head = `SELECT q.id ${pending} AND q.staff=? ORDER BY q.revision,q.rowid LIMIT 1`;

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
  const { results } = await db
    .prepare(
      `SELECT * FROM (
        SELECT q.id,q.staff,q.tried,${retryable} AS retryable,
          CASE WHEN json_valid(q.payload)
            THEN json_extract(q.payload,'$.firstAttemptAt') END AS firstAttemptAt,
          q.lease IS NOT NULL AND q.tried>=? AS busy,
          count(*) OVER (PARTITION BY q.staff) AS count,
          row_number() OVER (PARTITION BY q.staff ORDER BY q.revision,q.rowid) AS position
        ${pending}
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
  const result = await db
    .prepare(
      `UPDATE outbox SET sent=?,payload=NULL,lease=NULL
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
) {
  while (true) {
    const lease = crypto.randomUUID();
    const now = Date.now();
    const row = await db
      .prepare(
        `UPDATE outbox SET lease=?,tried=? WHERE id=(${head})
          AND (${retryable}) AND (lease IS NULL OR tried<?)
          RETURNING id,revision,status,note,payload`,
      )
      .bind(
        lease,
        new Date(now).toISOString(),
        orderId,
        Number(staff),
        ...limits(now),
      )
      .first<Message & { payload: string | null }>();
    if (!row) return;

    try {
      const { firstAttemptAt, ...payload } = row.payload
        ? JSON.parse(row.payload)
        : await compose(row);
      const ready = await db
        .prepare(
          `UPDATE outbox SET payload=? WHERE id=? AND lease=? AND id=(${head})`,
        )
        .bind(
          JSON.stringify({ ...payload, firstAttemptAt: firstAttemptAt ?? now }),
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
              "UPDATE outbox SET payload=json_set(payload,'$.firstAttemptAt',NULL) WHERE id=? AND lease=?",
            )
            .bind(row.id, lease)
            .run();
        throw Error("Pending delivery");
      }
      await db
        .prepare(
          "UPDATE outbox SET sent=?,lease=NULL,payload=NULL WHERE id=? AND lease=?",
        )
        .bind(new Date().toISOString(), row.id, lease)
        .run();
    } catch {
      await db
        .prepare("UPDATE outbox SET lease=NULL WHERE id=? AND lease=?")
        .bind(row.id, lease)
        .run();
      return;
    }
  }
}
