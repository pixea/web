import type { Order } from "@/db/schema";
import { orderFilter } from "./order-lookup.ts";

type HistoryItem = {
  id: string;
  orderId: string | null;
  reference: string | null;
  threadId: string | null;
  recipient: string;
  status: Order["status"] | null;
  revision: number;
  sent: string;
  subject: string | null;
  note: string | null;
  cancelled: number;
};

export function privateText(value: string) {
  return (
    /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/.test(value) ||
    /(?:\/auth(?:[/?#]|$)|[?&#](?:token|code)=|\b[A-Za-z0-9_-]{43,}\b)/i.test(
      value,
    )
  );
}

export async function messageHistory(db: D1Database, query: string, page = 0) {
  const filter = orderFilter(query);
  if (!filter || !Number.isSafeInteger(page) || page < 0 || page > 1000)
    return [];
  const order = `SELECT q.id AS id,q.orderId,o.reference,NULL AS threadId,o.email recipient,q.status,q.revision,q.sent,q.subject,q.note,q.id='cancelled-'||o.id cancelled
    FROM outbox q JOIN "order" o ON o.id=q.orderId
    WHERE q.staff=0 AND q.sent IS NOT NULL AND o.snapshot IS NOT NULL AND o.reference IS NOT NULL
    AND ${filter.sql}`;
  const direct =
    !query.trim() || filter.email
      ? `UNION ALL SELECT id,NULL,NULL,(SELECT threadId FROM supportMessage WHERE id=directMail.replyId),recipient,NULL,0,sent,subject,note,0 FROM directMail
    WHERE sent IS NOT NULL ${filter.email ? "AND recipient=?" : ""}`
      : "";
  const { results } = await db
    .prepare(`${order} ${direct} ORDER BY sent DESC,id DESC LIMIT 21 OFFSET ?`)
    .bind(...filter.params, ...(filter.email ? [filter.email] : []), page * 20)
    .all<HistoryItem>();
  return results.map((item) => ({
    ...item,
    note: item.note && !privateText(item.note) ? item.note : null,
    subject: item.subject && !privateText(item.subject) ? item.subject : null,
  }));
}
