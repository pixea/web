import type { Status } from "./sequence";

export type Ticket = {
  /** An order, an email thread, a single email, or mail to check in Resend. */
  kind: "order" | "thread" | "direct" | "event";
  id: string;
  created: string;
  customer: number;
  body: string | null;
  open: number;
  waiting: number;
  contact: string | null;
  subject: string | null;
  reference: string | null;
  status: Status | null;
  cancelled: number;
};

export const ticketPage = 20;

/** Every conversation with a customer, with its latest message first. */
export async function tickets(
  db: D1Database,
  {
    open,
    page,
    inbox,
  }: {
    open: boolean;
    page: number;
    /** Include the shared inbox, where it is switched on. */
    inbox: boolean;
  },
) {
  const shared = inbox
    ? `UNION ALL SELECT CASE WHEN threadId IS NULL THEN 'event' ELSE 'thread' END,coalesce(threadId,id),
        created,1,body,reviewed IS NULL,0 FROM supportMessage
      UNION ALL SELECT 'thread',m.threadId,d.created,0,d.note,0,d.sent IS NULL
        FROM directMail d JOIN supportMessage m ON m.id=d.replyId`
    : "";
  const { results } = await db
    .prepare(
      `WITH entry(kind,id,created,customer,body,open,waiting) AS (
        SELECT CASE WHEN orderId IS NULL THEN 'event' ELSE 'order' END,coalesce(orderId,id),
          created,1,body,reviewed IS NULL,0 FROM orderReply
        UNION ALL SELECT 'order',orderId,coalesce(created,sent,tried,''),0,note,0,sent IS NULL
          FROM outbox WHERE staff=0 AND length(trim(note))>0
        UNION ALL SELECT 'direct',id,created,0,note,0,sent IS NULL FROM directMail WHERE replyId IS NULL
        ${shared}
      ), ranked AS (
        SELECT kind,id,created,customer,body,
          max(open) OVER (PARTITION BY kind,id) open,
          max(waiting) OVER (PARTITION BY kind,id) waiting,
          row_number() OVER (PARTITION BY kind,id ORDER BY created DESC,customer DESC) position
        FROM entry
      )
      SELECT r.kind,r.id,r.created,r.customer,substr(r.body,1,200) body,r.open,r.waiting,
        coalesce(o.email,t.contact,d.recipient) contact,coalesce(t.subject,d.subject) subject,
        o.reference,o.status,o.cancelledAt IS NOT NULL cancelled
      FROM ranked r
      LEFT JOIN "order" o ON r.kind='order' AND o.id=r.id
      LEFT JOIN supportThread t ON r.kind='thread' AND t.id=r.id
      LEFT JOIN directMail d ON r.kind='direct' AND d.id=r.id
      WHERE r.position=1 ${open ? "AND r.open=1" : ""}
      ORDER BY r.created ${open ? "ASC" : "DESC"},r.id LIMIT ? OFFSET ?`,
    )
    .bind(ticketPage + 1, page * ticketPage)
    .all<Ticket>();
  return results;
}

/** How many conversations wait for an answer. */
export async function openTickets(db: D1Database, inbox: boolean) {
  return (
    (await db
      .prepare(
        `SELECT (SELECT count(DISTINCT coalesce(orderId,id)) FROM orderReply WHERE reviewed IS NULL)
        ${inbox ? "+(SELECT count(DISTINCT coalesce(threadId,id)) FROM supportMessage WHERE reviewed IS NULL)" : ""} n`,
      )
      .first<number>("n")) ?? 0
  );
}
