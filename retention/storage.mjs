export const day = 86400000;
const uuid =
  "[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const known = new RegExp(
  "^(original|thumbnail|marked)/((?:[a-f0-9]{64}|(?:gallery|corrections)/" +
    uuid +
    ")/" +
    uuid +
    ")$",
);

// All deletion decisions use these complete references, including legacy JSON,
// carts and corrections. Staff inventory uses the same ownership predicates.
const deadline = `CASE WHEN o.photoHold OR (o.cancelledAt IS NULL AND (NOT o.paid OR o.status!='delivered'))
 OR EXISTS(SELECT 1 FROM orderCorrection c WHERE c.orderId=o.id AND c.submittedAt IS NULL)
 THEN NULL ELSE o.photoExpires END`;

const galleryMatch = `p.id=substr(k,-36) AND k='gallery/'||p.galleryId||'/'||p.id
 AND (p.ready OR julianday(p.created)>julianday('now','-1 hour'))`;
const references = `refs(k,source,untilMs) AS (
 SELECT k,CASE WHEN p.ready THEN 'gallery' ELSE 'pending' END,g.expiresAt
 FROM input CROSS JOIN galleryPhoto p JOIN gallery g ON g.id=p.galleryId WHERE ${galleryMatch}
 UNION ALL SELECT k,'grace',since FROM input CROSS JOIN retentionLog WHERE key='grace:'||k AND state='grace'
 UNION ALL SELECT k,'cart',NULL FROM input
 WHERE EXISTS(SELECT 1 FROM user WHERE instr(cart,k))
    OR EXISTS(SELECT 1 FROM "guest-cart" WHERE instr(content,k))
 UNION ALL SELECT k,'order',${deadline} FROM input CROSS JOIN "order" o
 WHERE instr(o.snapshot,k) OR instr(o.items,k)
 UNION ALL SELECT k,'correction',${deadline} FROM input CROSS JOIN orderCorrection c JOIN "order" o ON o.id=c.orderId
 WHERE instr(c.uploads,k) OR instr(c.response,k)
)`;

// A null deadline keeps the object. MAX alone would ignore these rows.
export const referenceSql = `WITH input(k) AS (VALUES (?)),${references}
 SELECT count(*) n,count(untilMs) timed,max(untilMs) deadline FROM refs`;

export const inventorySql = `WITH files AS (SELECT value->>'path' path, value->>'key' k FROM json_each(?)),
 input(k) AS (SELECT DISTINCT k FROM files), ${references},
 owners AS (SELECT k, min(CASE source WHEN 'correction' THEN 1 WHEN 'gallery' THEN 2
   WHEN 'cart' THEN 3 WHEN 'order' THEN 4 WHEN 'pending' THEN 5 WHEN 'grace' THEN 6 END) priority
 FROM refs WHERE source!='grace' OR untilMs>? GROUP BY k)
 SELECT path,(SELECT since FROM retentionLog WHERE key=path AND state='waiting' AND reason='orphan') since,
 CASE priority WHEN 1 THEN 'order' WHEN 2 THEN 'gallery' WHEN 3 THEN 'cart'
 WHEN 4 THEN 'order' WHEN 5 THEN 'pending' WHEN 6 THEN 'grace' END reason
 FROM files LEFT JOIN owners USING(k)`;

async function read(statement, metrics) {
  const { results, meta } = await statement.all();
  if (metrics) metrics.referenceRowsRead += meta?.rows_read ?? 0;
  return results;
}

export async function inspect(db, key, now, metrics) {
  const [{ n, timed, deadline }] = await read(
    db.prepare(referenceSql).bind(key),
    metrics,
  );
  if (n !== timed || (n && protectedUntil(deadline, now))) return "protected";
  return n ? "expired" : "orphan";
}

function protectedUntil(until, now) {
  return !Number.isSafeInteger(until) || until <= 0 || until + 7 * day > now;
}

// A missing or out-of-date index can only lead to a full check, never deletion.
// Advance the high-water mark with the inserts in one transaction. Checkout
// also registers each new order in its acceptance batch.
async function backfill(db, now) {
  const cursor = await db
    .prepare("SELECT reason FROM retentionLog WHERE key='orderIndex'")
    .first();
  const after = Number(cursor?.reason ?? 0);
  const end = await db
    .prepare(
      'SELECT max(rowid) last FROM (SELECT rowid FROM "order" WHERE rowid>? ORDER BY rowid LIMIT 20)',
    )
    .bind(after)
    .first();
  if (end?.last == null) return;
  await db.batch([
    ...["snapshot", "items"].map((column) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO orderPhoto(objectKey,orderId)
      SELECT j.atom,o.id FROM "order" o,json_tree(o.${column}) j
      WHERE o.rowid>? AND o.rowid<=? AND j.key='s3Key' AND j.type='text'`,
        )
        .bind(after, end.last),
    ),
    db
      .prepare(
        "INSERT OR REPLACE INTO retentionLog VALUES('orderIndex',?,'scan',?)",
      )
      .bind(now, String(end.last)),
  ]);
}

export const indexSql = `WITH input(k) AS (SELECT value FROM json_each(?))
  SELECT k,${deadline} untilMs FROM input CROSS JOIN orderPhoto r
  JOIN "order" o ON o.id=r.orderId WHERE r.objectKey=k
  UNION ALL SELECT k,g.expiresAt FROM input CROSS JOIN galleryPhoto p
  JOIN gallery g ON g.id=p.galleryId WHERE ${galleryMatch}`;

async function protectedKeys(db, objects, now, metrics) {
  const keys = new Set(
    objects.map((object) => known.exec(object.key)?.[2]).filter(Boolean),
  );
  if (!keys.size) return new Set();
  const matches = await read(
    db.prepare(indexSql).bind(JSON.stringify([...keys])),
    metrics,
  );
  const protectedSet = new Set(
    matches
      .filter((row) => protectedUntil(row.untilMs, now))
      .map((row) => row.k),
  );
  // Compare a sample against the authoritative check while rolling out the index.
  if (
    protectedSet.size &&
    (await inspect(db, protectedSet.values().next().value, now, metrics)) !==
      "protected"
  ) {
    metrics.indexMismatch++;
    protectedSet.clear();
  }
  return protectedSet;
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

export async function sweep(
  { DB: db, PHOTOS: bucket },
  now,
  apply,
  maintain = true,
) {
  const started = Date.now();
  const summary = {
    visited: 0,
    indexed: 0,
    indexMismatch: 0,
    referenceRowsRead: 0,
    overdue: 0,
    elapsedMs: 0,
    scanAgeMs: 0,
    complete: false,
    protected: 0,
    waiting: 0,
    eligible: 0,
    removed: 0,
    failed: 0,
    unknown: 0,
  };
  if (apply && maintain) {
    // Pre-policy records have no trustworthy publication/delivery date.
    // Grant a full window from activation rather than guessing from updated.
    await db.batch([
      db
        .prepare(
          "UPDATE gallery SET expiresAt=?+retentionDays*86400000 WHERE share IS NOT NULL AND expiresAt IS NULL",
        )
        .bind(now),
      // Names and notes of clients go with the gallery they belong to.
      db
        .prepare(
          "DELETE FROM gallerySelection WHERE galleryId IN (SELECT id FROM gallery WHERE expiresAt<=?)",
        )
        .bind(now),
      db
        .prepare(
          "UPDATE gallery SET clientEmail=NULL,note=NULL,password=NULL,remind=0 WHERE expiresAt<=? AND coalesce(clientEmail,note,password) IS NOT NULL",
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
  if (apply && !maintain && !cursor?.reason) return summary;
  if (apply) await backfill(db, now);
  const page = await bucket.list({
    limit: 100,
    cursor: cursor?.reason || undefined,
  });
  summary.visited = page.objects.length;
  summary.complete = !page.truncated;
  const scan = cursor?.reason
    ? await db
        .prepare("SELECT since FROM retentionLog WHERE key='scanStart'")
        .first()
    : null;
  const began = scan?.since ?? now;
  summary.scanAgeMs = Math.max(0, now - began);
  const protectedSet = await protectedKeys(db, page.objects, now, summary);
  const indexed = page.objects.filter((object) =>
    protectedSet.has(known.exec(object.key)?.[2]),
  );
  summary.indexed = summary.protected = indexed.length;
  if (apply && indexed.length)
    await db
      .prepare(
        "DELETE FROM retentionLog WHERE key IN (SELECT value FROM json_each(?)) AND state!='deleted'",
      )
      .bind(JSON.stringify(indexed.map((object) => object.key)))
      .run();
  for (const object of page.objects) {
    const key = known.exec(object.key)?.[2];
    if (!key) {
      summary.unknown++;
      continue;
    }
    if (protectedSet.has(key)) continue;
    const reason = await inspect(db, key, now, summary);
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
    if (tracked && since <= now - 2 * day) summary.overdue++;
    if (!apply) continue;
    try {
      const current = await bucket.head(object.key);
      if (
        !current ||
        current.version !== object.version ||
        (await inspect(db, key, now, summary)) !== reason
      ) {
        await reset();
        continue;
      }
      await record("deleting", now);
      if ((await inspect(db, key, now, summary)) !== reason) {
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
  if (apply) {
    const log = (key, time, value) =>
      db
        .prepare("INSERT OR REPLACE INTO retentionLog VALUES(?,?,'scan',?)")
        .bind(key, time, value);
    await db.batch([
      log("cursor", now, page.truncated ? page.cursor : ""),
      ...(!scan ? [log("scanStart", began, "")] : []),
      ...(!page.truncated
        ? [log("lastScan", now, String(summary.scanAgeMs))]
        : []),
    ]);
  }
  summary.elapsedMs = Date.now() - started;
  return summary;
}
