import { randomBytes } from "node:crypto";
import { replyDomain } from "./reply-address";
import { webhookSecret } from "./resend-event";

export const supportInbox = "info@pixea.sk";

export function inboxEnabled() {
  return (
    process.env.PIXEA_ENVIRONMENT === "production" &&
    process.env.PIXEA_SUPPORT_INBOXES === supportInbox &&
    !!process.env.PIXEA_INBOUND_RESEND_KEY &&
    !!webhookSecret()
  );
}

export function canReply() {
  return inboxEnabled() && process.env.PIXEA_REPLY_DOMAIN === replyDomain;
}

export async function saveSupport(
  db: D1Database,
  id: string,
  contact: string,
  subject: string,
  body: string,
  messageId: string,
  threadId?: string,
) {
  const thread = threadId ?? id;
  const message =
    /^<[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+>$/.test(messageId) &&
    messageId.length <= 254
      ? messageId
      : null;
  const insert = db
    .prepare(
      "INSERT INTO supportMessage(id, threadId, messageId, body) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING",
    )
    .bind(id, thread, message, body);
  if (threadId) return insert.run();
  await db.batch([
    db
      .prepare(
        `INSERT INTO supportThread(id,mailbox,contact,subject,address)
      SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM supportMessage WHERE id=?)
      ON CONFLICT(id) DO NOTHING`,
      )
      .bind(
        id,
        supportInbox,
        contact,
        subject,
        "s-" + randomBytes(24).toString("hex") + "@" + replyDomain,
        id,
      ),
    insert,
  ]);
}

export async function replyMetadata(db: D1Database, id: string) {
  const row = await db
    .prepare(
      `SELECT t.address,t.contact,t.subject,m.messageId,root.messageId root
    FROM supportMessage m JOIN supportThread t ON t.id=m.threadId JOIN supportMessage root ON root.id=t.id
    WHERE m.id=? AND t.mailbox=?`,
    )
    .bind(id, supportInbox)
    .first<{
      address: string;
      contact: string;
      subject: string;
      messageId: string | null;
      root: string | null;
    }>();
  if (!row) return;
  const subject = row.subject || "Pixea";
  return {
    contact: row.contact,
    subject: /^re:/i.test(subject) ? subject : "Re: " + subject,
    replyTo: row.address,
    headers: row.messageId
      ? {
          "In-Reply-To": row.messageId,
          References:
            row.root && row.root !== row.messageId
              ? row.root + " " + row.messageId
              : row.messageId,
        }
      : undefined,
  };
}

export function markHandled(db: D1Database, id: string) {
  return db
    .prepare(
      `UPDATE supportMessage SET reviewed=? WHERE reviewed IS NULL AND (id=?
    OR (threadId=(SELECT threadId FROM supportMessage WHERE id=?) AND rowid<=(SELECT rowid FROM supportMessage WHERE id=?)))`,
    )
    .bind(new Date().toISOString(), id, id, id);
}
