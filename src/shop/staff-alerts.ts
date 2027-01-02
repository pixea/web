import { adminAccess } from "../db/permissions.ts";

/** Admins who switched on alerts, apart from the shop's own address. */
export async function alertRecipients(db: D1Database, shop: string) {
  try {
    const { results } = await db
      .prepare(
        `SELECT u.email FROM staffAlert a JOIN user u ON u.id=a.userId
        WHERE u.email IS NOT NULL AND ${adminAccess.replaceAll("user.", "u.")}
        ORDER BY u.email LIMIT 40`,
      )
      .all<{ email: string }>();
    return results
      .map(({ email }) => email)
      .filter((email) => email.toLowerCase() !== shop.toLowerCase());
  } catch {
    // The shop still gets its own copy while the table is being added.
    return [];
  }
}

export async function wantsAlerts(db: D1Database, userId: string) {
  try {
    return !!(await db
      .prepare("SELECT 1 FROM staffAlert WHERE userId=?")
      .bind(userId)
      .first());
  } catch {
    return false;
  }
}

export async function setAlerts(db: D1Database, userId: string, on: boolean) {
  await db
    .prepare(
      on
        ? `INSERT INTO staffAlert(userId) SELECT id FROM user
          WHERE id=? AND ${adminAccess} ON CONFLICT(userId) DO NOTHING`
        : "DELETE FROM staffAlert WHERE userId=?",
    )
    .bind(userId)
    .run();
}
