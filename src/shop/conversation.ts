import getDb from "@/db";
import { flush } from "./mail";
import type { Status } from "./sequence";

export type Entry = {
  id: string;
  body: string;
  created: string | null;
  customer: number;
  pending: number;
};

export async function conversation(orderId: string) {
  const { results } = await getDb()
    .$client.prepare(
      `SELECT id, note AS body, coalesce(created, sent, tried) AS created, 0 AS customer, 0 AS pending
      FROM outbox WHERE orderId=? AND staff=0 AND length(trim(note))>0
     UNION ALL
     SELECT id, body, created, 1, reviewed IS NULL FROM orderReply WHERE orderId=? AND body IS NOT NULL
     ORDER BY created`,
    )
    .bind(orderId, orderId)
    .all<Entry>();
  return results;
}

/** Automatic emails about an order, which carry no message of our own. */
export async function orderMail(orderId: string) {
  const { results } = await getDb()
    .$client.prepare(
      `SELECT q.id,q.status,q.revision,q.subject,q.sent,coalesce(q.sent,q.created,o.created) created
      FROM outbox q JOIN "order" o ON o.id=q.orderId
      WHERE q.orderId=? AND q.staff=0 AND length(trim(coalesce(q.note,'')))=0 ORDER BY created`,
    )
    .bind(orderId)
    .all<{
      id: string;
      status: Status;
      revision: number;
      subject: string | null;
      sent: string | null;
      created: string;
    }>();
  return results;
}

/** The newest reply nobody has dealt with yet. */
export async function latestReply(orderId: string) {
  return getDb()
    .$client.prepare(
      "SELECT id FROM orderReply WHERE orderId=? AND body IS NOT NULL AND reviewed IS NULL ORDER BY created DESC,rowid DESC LIMIT 1",
    )
    .bind(orderId)
    .first<string>("id");
}

export async function recordReply(orderId: string, id: string, text: string) {
  const db = getDb().$client;
  const [saved] = await db.batch([
    db
      .prepare(
        `INSERT INTO orderReply(id, orderId, body)
      SELECT ?, id, ? FROM "order" WHERE id=? AND snapshot IS NOT NULL AND cancelledAt IS NULL
      AND (SELECT count(*) FROM orderReply WHERE orderId=? AND created>=? AND body IS NOT NULL)<10
      ON CONFLICT(id) DO NOTHING`,
      )
      .bind(
        id,
        text,
        orderId,
        orderId,
        new Date(Date.now() - 60000).toISOString(),
      ),
    db
      .prepare(
        `INSERT INTO outbox(id, orderId, staff, revision, status, created)
      SELECT ?, id, 1, revision, status, strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM "order" WHERE id=? AND changes()=1`,
      )
      .bind("reply-" + id, orderId),
  ]);
  if (saved.meta.changes) {
    await flush(orderId);
    return true;
  }
  return !!(await db
    .prepare("SELECT 1 FROM orderReply WHERE id=? AND orderId=? AND body=?")
    .bind(id, orderId, text)
    .first());
}
