export const day = 86400000;
const uuid =
  "[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const known = new RegExp(
  "^(original|thumbnail)/((?:[a-f0-9]{64}|(?:gallery|corrections)/" +
    uuid +
    ")/" +
    uuid +
    ")$",
);

// A null deadline keeps the object. MAX alone would ignore these rows.
export const referenceSql = `
WITH input(k) AS (VALUES (?)), refs(untilMs) AS (
 SELECT g.expiresAt FROM gallery g JOIN galleryPhoto p ON g.id=p.galleryId,input
 WHERE k='gallery/'||g.id||'/'||p.id AND (p.ready OR julianday(p.created)>julianday('now','-1 hour'))
 UNION ALL SELECT since FROM retentionLog,input WHERE key='grace:'||k AND state='grace'
 UNION ALL SELECT NULL FROM user,input WHERE instr(cart,k)
 UNION ALL SELECT NULL FROM "guest-cart",input WHERE instr(content,k)
 UNION ALL SELECT CASE WHEN o.photoHold OR (o.cancelledAt IS NULL AND (NOT o.paid OR o.status!='delivered'))
 OR EXISTS(SELECT 1 FROM orderCorrection c WHERE c.orderId=o.id AND c.submittedAt IS NULL)
 THEN NULL ELSE o.photoExpires END FROM "order" o,input
 WHERE instr(o.snapshot,k) OR instr(o.items,k) OR EXISTS (
 SELECT 1 FROM orderCorrection c WHERE c.orderId=o.id AND (instr(c.uploads,k) OR instr(c.response,k)))
)
SELECT count(*) n,count(untilMs) timed,max(untilMs) deadline FROM refs`;

export async function inspect(db, key, now) {
  const { n, timed, deadline } = await db
    .prepare(referenceSql)
    .bind(key)
    .first();
  if (
    n !== timed ||
    (n &&
      (!Number.isSafeInteger(deadline) ||
        deadline <= 0 ||
        deadline + 7 * day > now))
  )
    return "protected";
  return n ? "expired" : "orphan";
}

async function reconcile(db, bucket, now) {
  const { results } = await db
    .prepare(
      `SELECT key,since FROM retentionLog
       WHERE key>coalesce((SELECT reason FROM retentionLog WHERE key='recovery'),'')
       AND state IN ('deleting','failed') ORDER BY key LIMIT 20`,
    )
    .all();
  let failed = 0;
  for (const entry of results) {
    try {
      if (await bucket.head(entry.key)) continue;
    } catch {
      failed++;
      continue;
    }
    await db
      .prepare(
        `UPDATE retentionLog SET state='deleted',since=?
         WHERE key=? AND since=? AND state IN ('deleting','failed')`,
      )
      .bind(now, entry.key, entry.since)
      .run();
  }
  await db
    .prepare(
      "INSERT OR REPLACE INTO retentionLog VALUES('recovery',?,'scan',?)",
    )
    .bind(now, results.length === 20 ? results.at(-1).key : "")
    .run();
  return failed;
}

export async function sweep({ DB: db, PHOTOS: bucket }, now, apply) {
  const summary = {
    protected: 0,
    waiting: 0,
    eligible: 0,
    removed: 0,
    failed: 0,
    unknown: 0,
  };
  if (apply) {
    // Pre-policy records have no trustworthy publication/delivery date.
    // Grant a full window from activation rather than guessing from updated.
    await db.batch([
      db
        .prepare(
          "UPDATE gallery SET expiresAt=?+retentionDays*86400000 WHERE share IS NOT NULL AND expiresAt IS NULL",
        )
        .bind(now),
      db
        .prepare(
          `UPDATE "order" SET photoExpires=? WHERE status='delivered' AND photoExpires IS NULL AND cancelledAt IS NULL`,
        )
        .bind(now + 60 * day),
      db
        .prepare(
          `DELETE FROM "guest-cart" WHERE julianday(json_extract(content,'$.saved'))<=julianday(?,'unixepoch','-37 days')`,
        )
        .bind(now / 1000),
      db
        .prepare(
          `UPDATE user SET cart=NULL WHERE cart IS NOT NULL AND julianday(json_extract(cart,'$.saved'))<=julianday(?,'unixepoch','-97 days')`,
        )
        .bind(now / 1000),
    ]);
    summary.failed = await reconcile(db, bucket, now);
  }
  // Resume bounded scans. Never treat a lifecycle rule as a reference check.
  const cursor = await db
    .prepare("SELECT reason FROM retentionLog WHERE key='cursor'")
    .first();
  const page = await bucket.list({
    limit: 100,
    cursor: cursor?.reason || undefined,
  });
  for (const object of page.objects) {
    const key = known.exec(object.key)?.[2];
    if (!key) {
      summary.unknown++;
      continue;
    }
    const reason = await inspect(db, key, now);
    const old = await db
      .prepare("SELECT * FROM retentionLog WHERE key=?")
      .bind(object.key)
      .first();
    const reset = () =>
      db
        .prepare("DELETE FROM retentionLog WHERE key=? AND state!='deleted'")
        .bind(object.key)
        .run();
    if (reason === "protected") {
      summary.protected++;
      if (old && apply) await reset();
      continue;
    }
    const tracked = old?.reason === reason && old.state !== "deleted";
    const since = tracked ? old.since : now;
    const record = async (state, time) =>
      db
        .prepare(
          "INSERT OR REPLACE INTO retentionLog(key,since,state,reason) VALUES(?,?,?,?)",
        )
        .bind(object.key, time, state, reason)
        .run();
    if (
      !(object.uploaded.getTime() <= now - day) ||
      (reason === "orphan" && since > now - day)
    ) {
      summary.waiting++;
      if (apply && !tracked) await record("waiting", now);
      continue;
    }
    summary.eligible++;
    if (!apply) continue;
    try {
      const current = await bucket.head(object.key);
      if (
        !current ||
        current.version !== object.version ||
        (await inspect(db, key, now)) !== reason
      ) {
        await reset();
        continue;
      }
      await record("deleting", now);
      if ((await inspect(db, key, now)) !== reason) {
        await reset();
        continue;
      }
      await bucket.delete(object.key);
      if (await bucket.head(object.key)) throw Error("Still present");
      await record("deleted", now);
      summary.removed++;
    } catch {
      await record("failed", now);
      summary.failed++;
    }
  }
  if (apply)
    await db
      .prepare(
        "INSERT OR REPLACE INTO retentionLog VALUES('cursor',?,'scan',?)",
      )
      .bind(now, page.truncated ? page.cursor : "")
      .run();
  return summary;
}
