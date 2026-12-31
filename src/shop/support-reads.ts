import getDb from "@/db";
type Item = {
  id: string;
  body: string;
  created: string;
  staff: number;
  pending: number;
};
export async function inboxRows(page: number) {
  const { results } = await getDb()
    .$client.prepare(
      `SELECT t.id,t.contact,t.subject,m.id message,m.created,m.reviewed,substr(m.body,1,160) preview
    FROM supportMessage m LEFT JOIN supportThread t ON t.id=m.threadId
    WHERE m.threadId IS NULL OR m.rowid=(SELECT x.rowid FROM supportMessage x WHERE x.threadId=m.threadId ORDER BY x.created DESC,x.rowid DESC LIMIT 1)
    ORDER BY m.created DESC,m.rowid DESC LIMIT 21 OFFSET ?`,
    )
    .bind(page * 20)
    .all<{
      id: string | null;
      message: string;
      created: string;
      reviewed: string | null;
      contact: string;
      subject: string;
      preview: string;
    }>();
  return results;
}
export async function threadRows(id: string) {
  const db = getDb().$client;
  const root = await db
    .prepare("SELECT contact,subject FROM supportThread WHERE id=?")
    .bind(id)
    .first<{ contact: string; subject: string }>();
  if (!root) return;
  const { results } = await db
    .prepare(
      `SELECT id,body,created,0 staff,reviewed IS NULL pending FROM supportMessage WHERE threadId=?
    UNION ALL SELECT d.id,d.note,d.created,1,d.sent IS NULL FROM directMail d JOIN supportMessage m ON m.id=d.replyId WHERE m.threadId=?
    ORDER BY created`,
    )
    .bind(id, id)
    .all<Item>();
  return { root, results };
}
