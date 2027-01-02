import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrations } from "../scripts/migrations.mjs";
import {
  day,
  sweep,
  inspect,
  indexSql,
  inventorySql,
} from "../retention/storage.mjs";
import { notify, bagStage, runRetention } from "../retention/notifications.mjs";
const now = Date.now(),
  g = crypto.randomUUID(),
  photo = crypto.randomUUID(),
  key = "gallery/" + g + "/" + photo;
function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const file of migrations()) sql.exec(file.sql);
  const db = {
    prepare(q) {
      const stmt = sql.prepare(q);
      return {
        first: () => stmt.get(),
        all: () => ({ results: stmt.all() }),
        bind(...args) {
          return {
            first: () => stmt.get(...args),
            all: () => ({ results: stmt.all(...args) }),
            run: () => stmt.run(...args),
          };
        },
      };
    },
    batch: (stmts) => stmts.map((stmt) => stmt.run()),
  };
  const objects = new Map(
    ["original/", "thumbnail/"].map((prefix) => [
      prefix + key,
      {
        key: prefix + key,
        uploaded: new Date(now - 100 * day),
        version: "1",
        size: 5,
      },
    ]),
  );
  const env = {
    DB: db,
    AUTH_SECRET: "test",
    PHOTOS: {
      head: (k) => objects.get(k),
      list: () => ({ objects: [...objects.values()] }),
      delete: (k) => objects.delete(k),
    },
  };
  sql.exec(`INSERT INTO user(id,email,emailVerified) VALUES('p','studio@example.invalid',1),('a','a@example.invalid',1),('b','b@example.invalid',1);
 UPDATE user SET roles=json_array('customer','photographer') WHERE id='p';
 INSERT INTO photographer(userId) VALUES('p');
 INSERT INTO gallery(id,photographerId,title,share,expiresAt) VALUES('${g}','p','test','inv',${now + 14 * day});
 INSERT INTO galleryPhoto(id,galleryId,name,size,ready) VALUES('${photo}','${g}','test.jpg',5,1);
 INSERT INTO galleryRecipient VALUES('${g}','a','inv','en',NULL),('${g}','b','inv','en',1);`);
  return { env, sql, objects };
}
test("a protected order overrides an expired gallery, followed by grace, hold, retry and audit", async (t) => {
  const { env, sql, objects } = fixture(t);
  sql.exec(`UPDATE gallery SET expiresAt=${now - 9 * day};
 INSERT INTO "order"(id,email,items,photoExpires,status) VALUES('o','a@example.invalid','["${key}"]',${now - 7 * day},'delivered')`);
  assert.equal(await inspect(env.DB, key, now), "protected");
  sql.exec('UPDATE "order" SET paid=1,photoHold=1');
  assert.equal(await inspect(env.DB, key, now), "protected");
  sql.exec('UPDATE "order" SET photoHold=0');
  assert.equal(await inspect(env.DB, key, now - 1), "protected");
  assert.equal((await sweep(env, now, false)).eligible, 2);
  assert.equal(objects.size, 2);
  const remove = env.PHOTOS.delete;
  env.PHOTOS.delete = () => {
    throw Error("unavailable");
  };
  assert.equal((await sweep(env, now, true)).failed, 2);
  env.PHOTOS.delete = remove;
  assert.equal((await sweep(env, now, true)).removed, 2);
  assert.equal(objects.size, 0);
  assert.equal(
    sql
      .prepare("SELECT count(*) n FROM retentionLog WHERE state='deleted'")
      .get().n,
    2,
  );
  assert.ok(sql.prepare('SELECT items FROM "order"').get().items.includes(key));
});
test("orphan timer starts again after a bag reference and ignores unknown files", async (t) => {
  const { env, sql, objects } = fixture(t);
  sql.exec("DELETE FROM galleryPhoto");
  objects.set("logo", { key: "logo" });
  assert.equal((await sweep(env, now, true)).waiting, 2);
  sql.exec(
    `INSERT INTO "guest-cart"(id,content) VALUES('guest','{"key":"${key}"}')`,
  );
  assert.equal((await sweep(env, now + day, true)).protected, 2);
  sql.exec('DELETE FROM "guest-cart"');
  assert.equal((await sweep(env, now + 2 * day, true)).waiting, 2);
  assert.equal((await sweep(env, now + 3 * day, true)).removed, 2);
  assert.ok(objects.has("logo"));
});
test("gallery mail is per recipient and deadline, excludes downloaders, respects extension and revocation", async (t) => {
  const { env, sql } = fixture(t);
  const sent = [];
  const run = async (at) => notify(env, at, (_, email) => sent.push(email));
  await run(now);
  await run(now);
  assert.deepEqual(sent.sort(), [
    "a@example.invalid",
    "studio@example.invalid",
  ]);
  sql.exec("UPDATE gallery SET expiresAt=expiresAt+" + day);
  await run(now);
  assert.equal(sent.length, 2);
  sql.exec("UPDATE galleryRecipient SET downloaded=1");
  await run(now + day);
  await run(now + 15 * day);
  assert.deepEqual(sent.slice(2), [
    "studio@example.invalid",
    "studio@example.invalid",
  ]);
  sql.exec("UPDATE gallery SET share=NULL,expiresAt=expiresAt+1");
  await run(now + 16 * day);
  assert.equal(sent.length, 4);
});
test("verified and opted-in bags only, once per interval, never after expiry or checkout", async (t) => {
  const { env, sql } = fixture(t);
  sql.exec("UPDATE gallery SET share=NULL");
  const cart = JSON.stringify({
    id: "bag",
    saved: new Date(now).toISOString(),
    items: [{ files: { items: [{ s3Key: key, size: 5 }] } }],
  });
  sql.prepare("UPDATE user SET cart=? WHERE id='a'").run(cart);
  let count = 0;
  const run = (days) => notify(env, now + days * day, () => count++);
  await run(1);
  assert.equal(count, 0);
  sql.exec("UPDATE user SET reminderLocale='en'");
  await run(1);
  await run(1);
  await run(7);
  assert.equal(count, 2);
  assert.equal(
    bagStage(new Date(now).toISOString(), now + 90 * day),
    undefined,
  );
  sql.exec("UPDATE user SET cart=NULL");
  await run(10);
  assert.equal(count, 2);
});
test("only explicit cancellations start a cancellation deadline", async (t) => {
  const { sql, env } = fixture(t);
  sql.exec(
    `DELETE FROM galleryPhoto; INSERT INTO "order"(id,email,items) VALUES('o','a@example.invalid','["${key}"]')`,
  );
  assert.equal(await inspect(env.DB, key, now + 90 * day), "protected");
  sql.exec(
    `UPDATE "order" SET cancelledAt=${now},photoExpires=${now + 14 * day}`,
  );
  assert.equal(await inspect(env.DB, key, now + 21 * day - 1), "protected");
  assert.equal(await inspect(env.DB, key, now + 21 * day), "expired");
});

test("late reference and object replacement both veto physical deletion", async (t) => {
  const { env, sql, objects } = fixture(t);
  sql.exec("UPDATE gallery SET expiresAt=" + (now - 9 * day));
  env.PHOTOS.head = (k) => {
    if (k.startsWith("original/")) {
      sql.exec(
        `INSERT INTO "guest-cart" (id,content) VALUES ('late','{"key":"${key}"}')`,
      );
    }
    return objects.get(k);
  };
  assert.equal((await sweep(env, now, true)).removed, 0);
  sql.exec('DELETE FROM "guest-cart"');
  env.PHOTOS.head = (k) => ({ ...objects.get(k), version: "replaced" });
  assert.equal((await sweep(env, now, true)).removed, 0);
  assert.equal(objects.size, 2);
});

for (const veto of ["late reference", "last check", "replacement"]) {
  test(`an orphan needs a new full day after a ${veto} veto`, async (t) => {
    const { env, sql, objects } = fixture(t);
    objects.delete("thumbnail/" + key);
    sql.exec("DELETE FROM galleryPhoto");
    const reference = `INSERT INTO "guest-cart" (id,content) VALUES ('late','{"key":"${key}"}')`;
    assert.equal((await sweep(env, now, true)).waiting, 1);
    const head = env.PHOTOS.head;
    if (veto === "last check")
      sql.exec(`CREATE TRIGGER add_reference AFTER INSERT ON retentionLog
        WHEN NEW.state='deleting' BEGIN ${reference}; END`);
    else
      env.PHOTOS.head = (k) => {
        if (veto === "late reference") sql.exec(reference);
        else objects.set(k, { ...head(k), version: "2" });
        return head(k);
      };
    assert.equal((await sweep(env, now + day, true)).removed, 0);
    assert.equal(objects.size, 1);
    env.PHOTOS.head = head;
    sql.exec('DROP TRIGGER IF EXISTS add_reference; DELETE FROM "guest-cart"');
    const restart = now + day + 1000;
    assert.equal((await sweep(env, restart, true)).waiting, 1);
    assert.equal((await sweep(env, restart + day - 1, true)).waiting, 1);
    assert.equal((await sweep(env, restart + day, true)).removed, 1);
  });
}

test("a failed audit records the failure time and reconciles absent originals without deleting again", async (t) => {
  const { env, sql, objects } = fixture(t);
  sql.exec("DELETE FROM galleryPhoto");
  await sweep(env, now, true);
  sql.exec(`CREATE TRIGGER interrupt BEFORE INSERT ON retentionLog
    WHEN NEW.state='deleted' BEGIN SELECT raise(ABORT,'interrupted'); END`);
  assert.equal((await sweep(env, now + day, true)).failed, 2);
  assert.equal(objects.size, 0);
  const count = (state, since) =>
    sql
      .prepare(
        "SELECT count(*) n FROM retentionLog WHERE state=? AND since=? AND reason='orphan'",
      )
      .get(state, since).n;
  assert.equal(count("failed", now + day), 2);
  sql.exec("DROP TRIGGER interrupt");
  const deletes = t.mock.fn();
  env.PHOTOS.delete = deletes;
  assert.equal((await sweep(env, now + day + 1, true)).removed, 0);
  assert.equal(deletes.mock.callCount(), 0);
  assert.equal(count("deleted", now + day + 1), 2);
});

test("recovery rotates past 20 present or unavailable objects and never removes by log alone", async (t) => {
  const { env, sql } = fixture(t);
  const keys = Array.from(
    { length: 22 },
    () => "original/gallery/" + g + "/" + crypto.randomUUID(),
  ).sort();
  for (const [i, k] of keys.entries())
    sql
      .prepare("INSERT INTO retentionLog VALUES(?,?,?,'expired')")
      .run(k, now, i % 2 ? "failed" : "deleting");
  const checked = [];
  env.PHOTOS.head = (k) => {
    checked.push(k);
    if (k === keys[0] && checked.length === 1) throw Error("offline");
    if (k > keys[0] && k < keys[20]) return { key: k };
  };
  const deleted = [];
  env.PHOTOS.delete = (k) => deleted.push(k);
  assert.equal((await sweep(env, now, false)).failed, 0);
  assert.deepEqual(checked, []);
  assert.equal((await sweep(env, now, true)).failed, 1);
  assert.deepEqual(checked, keys.slice(0, 20));
  await sweep(env, now + 1, true);
  assert.deepEqual(checked, keys);
  const recovered = () =>
    sql
      .prepare(
        "SELECT key FROM retentionLog WHERE state='deleted' AND reason='expired' ORDER BY key",
      )
      .all()
      .map((row) => row.key);
  assert.deepEqual(recovered(), keys.slice(20));
  await sweep(env, now + 2, true);
  assert.deepEqual(recovered(), [keys[0], ...keys.slice(20)]);
  assert.deepEqual(deleted, []);
});

test("a failed staff alert survives successful cleanup and midnight, with the original idempotency key", async (t) => {
  const { env, sql } = fixture(t);
  env.PIXEA_STAFF_EMAIL = "staff@example.invalid";
  sql.exec("UPDATE gallery SET expiresAt=" + (now - 9 * day));
  const remove = env.PHOTOS.delete;
  env.PHOTOS.delete = () => {
    throw Error("unavailable");
  };
  const attempts = [];
  const send = (...args) => {
    attempts.push(args);
    if (attempts.length === 1) throw Error("lost response");
  };
  const midnight = (Math.floor(now / day) + 1) * day;
  const run = (at, apply = true, deliver = send) =>
    runRetention(env, at, apply, false, deliver);
  const alertState = () =>
    sql.prepare("SELECT state FROM retentionLog WHERE reason='cleanup'").get()
      ?.state;
  assert.equal((await run(midnight - 1)).failed, 2);
  assert.equal(alertState(), "pending");
  env.PHOTOS.delete = remove;
  await run(midnight, false);
  await run(midnight, true, false);
  assert.equal(attempts.length, 1);
  assert.equal((await run(midnight + 1)).failed, 0);
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(attempts[0][1], env.PIXEA_STAFF_EMAIL);
  assert.doesNotMatch(
    JSON.stringify(attempts),
    /gallery\/|original\/|thumbnail\/|unavailable/,
  );
  assert.equal(alertState(), "sent");
  await run(midnight + 2);
  assert.equal(attempts.length, 2);
});

test("scan failures alert staff once a day, surface the original error and skip customer notices", async (t) => {
  const { env, sql } = fixture(t);
  const error = Error("private bucket details");
  env.PHOTOS.list = () => {
    throw error;
  };
  const sent = [];
  const run = (at) =>
    runRetention(env, at, true, true, (...args) => sent.push(args));
  await assert.rejects(run(now), (e) => e === error);
  assert.equal(sent.length, 0);
  assert.equal(
    sql
      .prepare("SELECT count(*) n FROM retentionLog WHERE state='pending'")
      .get().n,
    1,
  );
  env.PIXEA_STAFF_EMAIL = "staff@example.invalid";
  for (const at of [now, now, now + day])
    await assert.rejects(run(at), (e) => e === error);
  assert.deepEqual(
    sent.map(([, to]) => to),
    [env.PIXEA_STAFF_EMAIL, env.PIXEA_STAFF_EMAIL],
  );
  assert.notEqual(sent[0][0], sent[1][0]);
  assert.doesNotMatch(JSON.stringify(sent), /private bucket details/);
});

test("staff receive a best-effort alert if the audit database itself is unavailable", async (t) => {
  const { env } = fixture(t);
  env.PIXEA_STAFF_EMAIL = "staff@example.invalid";
  const error = Error("private D1 details");
  env.DB.prepare = () => {
    throw error;
  };
  const sent = [];
  await assert.rejects(
    runRetention(env, now, true, true, (...args) => sent.push(args)),
    (e) => e === error,
  );
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1], env.PIXEA_STAFF_EMAIL);
  assert.doesNotMatch(JSON.stringify(sent), /private D1 details/);
});

test("correction-only photos remain protected while a correction is pending", async (t) => {
  const { env, sql } = fixture(t);
  sql.exec(`DELETE FROM galleryPhoto;
    INSERT INTO "order"(id,email,status,paid,photoExpires) VALUES('o','a@example.invalid','delivered',1,${now - 10 * day});
    INSERT INTO orderCorrection(id,orderId,version,flags,uploads) VALUES('c','o',1,'[]','["${key}"]')`);
  assert.equal(await inspect(env.DB, key, now), "protected");
  sql.exec("UPDATE orderCorrection SET submittedAt=datetime('now')");
  assert.equal(await inspect(env.DB, key, now), "expired");
});

test("a bag reminder reserves its interval once even if the provider response is lost", async (t) => {
  const { env, sql } = fixture(t);
  sql.exec("UPDATE gallery SET share=NULL");
  const save = (when) =>
    sql.prepare("UPDATE user SET reminderLocale='sk',cart=? WHERE id='a'").run(
      JSON.stringify({
        id: "bag",
        locale: "sk",
        saved: new Date(when).toISOString(),
        items: [
          {
            files: { items: [{ s3Key: key, name: "private.jpg", size: 5 }] },
          },
        ],
      }),
    );
  save(now);
  const sent = [];
  const run = (days) =>
    notify(env, now + days * day, (...args) => {
      sent.push(args);
      if (sent.length === 1) throw Error("Lost response after acceptance");
    });
  await Promise.all([run(1), run(1)]);
  await run(2);
  assert.equal(sent.length, 1);
  const state = () =>
    sql
      .prepare(
        "SELECT state FROM retentionLog WHERE reason='bag' ORDER BY since",
      )
      .all()
      .map((row) => row.state);
  assert.deepEqual(state(), ["attempted"]);
  const [, email, subject, text, headers] = sent[0];
  assert.equal(email, "a@example.invalid");
  assert.equal(subject, "Nedokončená objednávka");
  assert.match(text, /V košíku na vás čaká jedna fotka/);
  assert.match(text, /sk\/objednavka\/pokracovat#/);
  assert.doesNotMatch(text, /private|gallery\//);
  assert.equal(headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  await run(7);
  await run(8);
  assert.deepEqual(state(), ["attempted", "sent"]);
  assert.equal(sent.length, 2);
  save(now + 9 * day);
  await run(9);
  assert.equal(sent.length, 2);
  await run(10);
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent.map(([key]) => key)).size, 3);
});

test("opt-out, checkout, edits and missing originals veto reminders during the last check", async (t) => {
  const { env, sql } = fixture(t);
  sql.exec("UPDATE gallery SET share=NULL");
  const cart = {
    id: "saved",
    saved: new Date(now).toISOString(),
    items: [{ files: { items: [{ s3Key: key, size: 5 }] } }],
  };
  const head = env.PHOTOS.head;
  const sent = [];
  for (const change of [
    "reminderLocale=NULL",
    "cart=NULL",
    "cart='{}'",
    "emailVerified=NULL",
    null,
  ]) {
    sql
      .prepare(
        "UPDATE user SET reminderLocale='en',emailVerified=1,cart=? WHERE id='a'",
      )
      .run(JSON.stringify(cart));
    env.PHOTOS.head = (k) => {
      if (!change) return null;
      sql.exec("UPDATE user SET " + change + " WHERE id='a'");
      return head(k);
    };
    await notify(env, now + day, (...args) => sent.push(args));
  }
  assert.equal(sent.length, 0);
  assert.equal(sql.prepare("SELECT count(*) n FROM retentionLog").get().n, 0);
  env.PHOTOS.head = head;
  await notify(env, now + day, (...args) => sent.push(args));
  assert.equal(sent.length, 1);
  assert.match(sent[0][3], /en\/order\/resume#/);
  sql.exec("UPDATE user SET cart=NULL");
  await notify(env, now + 7 * day, (...args) => sent.push(args));
  assert.equal(sent.length, 1);
});

test("the index only skips protected keys, including legacy backfill, and never authorizes deletion", async (t) => {
  const { env, sql } = fixture(t);
  sql.exec("DELETE FROM galleryPhoto");
  const order = sql.prepare(
    `INSERT INTO "order"(id,email,snapshot,items) VALUES(?,'test@example.invalid',?,?)`,
  );
  for (let i = 0; i < 20; i++) order.run(String(i), null, "[]");
  order.run(
    "legacy",
    null,
    JSON.stringify([{ files: { items: [{ s3Key: key }] } }]),
  );
  const first = await sweep(env, now, true);
  assert.equal(first.indexed, 0);
  assert.equal(first.protected, 2);
  const second = await sweep(env, now + day, true);
  assert.equal(second.indexed, 2);
  assert.equal(second.indexMismatch, 0);
  assert.equal(sql.prepare("SELECT count(*) n FROM orderPhoto").get().n, 1);
  const plan = sql
    .prepare("EXPLAIN QUERY PLAN " + indexSql)
    .all(JSON.stringify([key]))
    .map((row) => row.detail)
    .join(" ");
  assert.match(plan, /SEARCH r USING COVERING INDEX .*objectKey/);
  assert.match(plan, /SEARCH p USING INDEX .*id/);
  const inventory = () =>
    sql
      .prepare(inventorySql)
      .get(JSON.stringify([{ path: "original/" + key, key }]), now).reason;
  assert.equal(inventory(), "order");
  sql.exec(
    `UPDATE "order" SET paid=1,status='delivered',photoExpires=${now - 10 * day}`,
  );
  sql
    .prepare("INSERT INTO 'guest-cart'(id,content) VALUES('bag',?)")
    .run(JSON.stringify({ key, saved: new Date(now).toISOString() }));
  assert.equal(inventory(), "cart");
  const shared = await sweep(env, now + day, true);
  assert.equal(shared.indexed, 0);
  assert.equal(shared.removed, 0);
  sql.exec("DELETE FROM 'guest-cart'");
  assert.equal((await sweep(env, now + day, true)).removed, 2);
});

test("extra pages advance the cursor and measure a full pass without repeating maintenance", async (t) => {
  const { env, sql, objects } = fixture(t);
  let pages = 0;
  env.PHOTOS.list = ({ cursor }) => {
    pages++;
    const entries = [...objects.values()];
    return cursor
      ? { objects: [entries[1]], truncated: false }
      : { objects: [entries[0]], truncated: true, cursor: "next" };
  };
  assert.equal((await sweep(env, now, true)).complete, false);
  const second = await sweep(env, now + 300000, true, false);
  assert.equal(second.scanAgeMs, 300000);
  assert.equal(second.complete, true);
  assert.equal(
    sql.prepare("SELECT reason FROM retentionLog WHERE key='lastScan'").get()
      .reason,
    "300000",
  );
  await sweep(env, now + 600000, true, false);
  assert.equal(pages, 2);
});

test("a client is reminded once in the last week, only when asked and not downloaded", async (t) => {
  const { env, sql } = fixture(t);
  sql.exec(
    "DELETE FROM galleryRecipient;UPDATE gallery SET host='example.invalid',clientEmail='client@example.invalid',note='private note',password='digest',agreed=3",
  );
  const sent = [];
  const run = (days) =>
    notify(env, now + days * day, (...args) => {
      if (args[1] === "client@example.invalid") sent.push(args);
    });
  await run(8);
  assert.equal(sent.length, 0);
  sql.exec("UPDATE gallery SET remind=1");
  await run(6);
  assert.equal(sent.length, 0);
  sql.exec("UPDATE gallery SET downloaded=1");
  await run(8);
  assert.equal(sent.length, 0);
  sql.exec("UPDATE gallery SET downloaded=NULL");
  await run(8);
  await run(9);
  assert.equal(sent.length, 1);
  const body = sent[0].slice(2).filter((part) => typeof part === "string");
  assert.ok(body.some((part) => part.includes("/sk/galeria#" + g + ".")));
  assert.ok(!body.join().includes("private note"));
  await sweep(env, now + 15 * day, true);
  assert.deepEqual(
    {
      ...sql
        .prepare("SELECT clientEmail,note,password,remind FROM gallery")
        .get(),
    },
    { clientEmail: null, note: null, password: null, remind: 0 },
  );
});
