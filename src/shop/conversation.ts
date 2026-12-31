import getDb from "@/db";
import { flush } from "./mail";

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
