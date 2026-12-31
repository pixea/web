/**
 * Reminders and offers are advertising. Regular sign-ups start with them on, which
 * is not consent, so it leaves no record. Ticking the box in the account is:
 * § 116 of Act 452/2021 asks us to keep that proof and the confirmation of a
 * withdrawal for four years. Each consent is one retentionLog row:
 * agreed → withdrawn → confirmed (the customer has been told).
 */
type Statement = { bind(...values: unknown[]): unknown };
type Database = {
  prepare(query: string): Statement;
  batch(statements: never[]): unknown;
};

/** NULL is off, also after an opt-out. Older accounts may hold an unused "auto". */
export const subscribed = "reminderLocale IN ('sk','en')";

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
         AND emailVerified IS NOT NULL AND (${subscribed}) IS NOT TRUE`,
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
