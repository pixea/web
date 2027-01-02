import { digest } from "./secrets";
import getDb from "@/db";

export async function withinLimit(
  identity: string,
  limit: number,
  seconds: number,
) {
  const db = getDb().$client;
  const now = Date.now();
  const [, result] = await db.batch([
    db.prepare("DELETE FROM mfaLimit WHERE expires<=?").bind(now),
    db
      .prepare(
        `INSERT INTO mfaLimit (bucket, attempts, expires) VALUES (?,1,?)
      ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<?`,
      )
      .bind(digest(identity), now + seconds * 1000, limit),
  ]);
  return result.meta.changes === 1;
}
