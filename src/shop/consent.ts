/**
 * Reminders and offers are advertising. § 116 of Act 452/2021 asks for prior
 * consent that we can prove, and for keeping that proof and the confirmation
 * of a withdrawal for four years. Each consent is one retentionLog row:
 * agreed → withdrawn → confirmed (the customer has been told).
 */
type Statement = { bind(...values: unknown[]): unknown };
type Database = {
  prepare(query: string): Statement;
  batch(statements: never[]): unknown;
};

/** Only an explicit choice counts. Older accounts hold an automatic "auto". */
export const consented = "reminderLocale IN ('sk','en')";

export async function agree(
  db: Database,
  id: string,
  locale: "sk" | "en",
  wording: string,
  now = Date.now(),
) {
  await db.batch([
    db
      .prepare(
        `UPDATE user SET reminderLocale=? WHERE id=? AND email IS NOT NULL
         AND emailVerified IS NOT NULL AND (${consented}) IS NOT TRUE`,
      )
      .bind(locale, id),
    db
      .prepare(
        `INSERT INTO retentionLog(key,since,state,reason)
         SELECT ?,?,'agreed',json_object('email',email,'locale',?,'wording',?,'agreed',?)
         FROM user WHERE id=? AND changes()=1`,
      )
      .bind(
        "consent:" + id + ":" + crypto.randomUUID(),
        now,
        locale,
        wording,
        now,
        id,
      ),
  ] as never[]);
}

export async function withdraw(db: Database, id: string, now = Date.now()) {
  await db.batch([
    db.prepare("UPDATE user SET reminderLocale=NULL WHERE id=?").bind(id),
    db
      .prepare(
        `UPDATE retentionLog SET state='withdrawn',since=?,
         reason=json_set(reason,'$.withdrawn',?)
         WHERE key GLOB ? AND state='agreed'`,
      )
      .bind(now, now, "consent:" + id + ":*"),
  ] as never[]);
}
