import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrateProduction, migrations } from "../scripts/migrations.mjs";

const files = migrations();
const drop = files.findIndex(
  (f) => f.name === "0027_remove_photographer_flag.sql",
);
assert(drop > 0);
const beforeDrop = files.slice(0, drop);

function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(
    "CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY, name TEXT UNIQUE)",
  );
  const apply = (file) => {
    db.exec(file.sql);
    db.prepare("INSERT INTO d1_migrations(name) VALUES (?)").run(file.name);
  };
  apply(files[0]);
  const target = { uuid: "prod", name: "pixea-production", jurisdiction: "eu" };
  const recovery = { bookmark: "test-bookmark" };
  const request = async ({ method, path, body }) => {
    if (method === "GET" && path === "/d1/database/prod") return target;
    if (method === "GET" && path === "/d1/database/prod/time_travel/bookmark")
      return recovery;
    assert.equal(method, "POST");
    assert.equal(path, "/d1/database/prod/query");
    assert.match(body.sql, /^(SELECT|PRAGMA)/);
    return [
      {
        success: true,
        results: db
          .prepare(body.sql)
          .all()
          .map((row) => ({ ...row })),
      },
    ];
  };
  const run = (
    write = () => assert.fail("Unexpected migration"),
    plan = beforeDrop,
  ) => migrateProduction(request, "prod", write, plan);
  return { db, target, recovery, run, apply };
}

test("upgrade existing records, verify the journal and rerun without writes", async (t) => {
  const { db, run, apply } = setup(t);
  db.exec(`INSERT INTO user(id,email) VALUES('u','test@example.invalid');
    INSERT INTO "order"(id,userId,email,items) VALUES ('o','u','test@example.invalid','["original"]');
    INSERT INTO "guest-cart"(id,content) VALUES ('cart','{"items":["original"]}');
    INSERT INTO product(id) VALUES ('print')`);
  await run(() => beforeDrop.slice(1).forEach(apply));
  await run();
  assert.equal(
    db
      .prepare(
        'SELECT items FROM "order" JOIN user ON user.id="order".userId WHERE revision=0',
      )
      .get().items,
    '["original"]',
  );
  assert.equal(
    db.prepare('SELECT content FROM "guest-cart"').get().content,
    '{"items":["original"]}',
  );
  assert.equal(
    db.prepare("SELECT materialRules FROM product").get().materialRules,
    null,
  );
  assert.equal(
    db.prepare("SELECT count(*) n FROM d1_migrations").get().n,
    beforeDrop.length,
  );
});

test("manual studio migration preserves roles, profiles, galleries and photos", async (t) => {
  const { db, apply, run } = setup(t);
  beforeDrop.slice(1).forEach(apply);
  db.exec(`
    INSERT INTO user(id,emailVerified,roles) VALUES
      ('owner',1,json_array('customer','photographer','admin')),
      ('dormant',1,json_array('customer'));
    INSERT INTO photographer(userId,slug,name,logo) VALUES
      ('owner','studio','Studio','logo'),('dormant','old','Old',NULL);
    INSERT INTO gallery(id,photographerId,title,share) VALUES ('g','owner','Wedding','link');
    INSERT INTO galleryPhoto(id,galleryId,name,size) VALUES ('p','g','image.jpg',123);
  `);
  const data = () =>
    db
      .prepare(
        `
    SELECT u.id,u.roles,p.slug,p.name,p.logo,g.title,g.share,a.name AS photo
    FROM user u JOIN photographer p ON u.id=p.userId
    LEFT JOIN gallery g ON g.photographerId=u.id
    LEFT JOIN galleryPhoto a ON a.galleryId=g.id ORDER BY u.id
  `,
      )
      .all();
  const original = data();
  await assert.rejects(run(undefined, files), /Coordinate.*0027/);
  apply(files[drop]);
  assert.deepEqual(data(), original);
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM pragma_table_info('photographer') WHERE name='enabled'",
      )
      .get().n,
    0,
  );
  await run(() => files.slice(drop + 1).forEach(apply), files);
  await run(undefined, files);
});

test("reject the wrong database, missing recovery point, unsafe SQL or unexpected history before writing", async (t) => {
  const { run, target, recovery, db } = setup(t);
  for (const [key, value] of [
    ["name", "pixea-preview"],
    ["uuid", "other"],
    ["jurisdiction", "other"],
  ]) {
    const old = target[key];
    target[key] = value;
    await assert.rejects(run(), /target/);
    target[key] = old;
  }
  await assert.rejects(
    run(undefined, [
      ...beforeDrop,
      { name: "0007_drop.sql", sql: "DROP TABLE user;" },
    ]),
    /Coordinate/,
  );
  const changed = structuredClone(beforeDrop);
  changed[1].sql += "\nDROP TABLE product;";
  await assert.rejects(run(undefined, changed), /Coordinate/);
  recovery.bookmark = "";
  await assert.rejects(run(), /bookmark/);
  db.exec(
    "INSERT INTO d1_migrations(name) VALUES('0002_private_galleries.sql')",
  );
  await assert.rejects(run(), /history/);
});

test("stop on schema drift, migration failure or incomplete application", async (t) => {
  const { run, db, apply } = setup(t);
  await assert.rejects(
    run(() => {
      throw Error("Wrangler failed");
    }),
    /Wrangler failed/,
  );
  await assert.rejects(
    run(() => apply(files[1])),
    /history/,
  );
  db.exec("DROP INDEX orders_by_email");
  await assert.rejects(run(), /schema/);
});

test("a bad foreign key blocks publication even on a retry", async (t) => {
  const { db, apply, run } = setup(t);
  db.exec(`PRAGMA foreign_keys=off;
    INSERT INTO "order"(id,userId,email) VALUES('o','missing','test@example.invalid');
    PRAGMA foreign_keys=on`);
  await assert.rejects(
    run(() => beforeDrop.slice(1).forEach(apply)),
    /integrity/,
  );
  await assert.rejects(run(), /integrity/);
});

test("MCP migrations preserve legacy dev grants and revocation clears reviews and drafts", (t) => {
  const { db } = setup(t);
  db.exec(readFileSync("mcp/preview.sql", "utf8"));
  db.exec(`INSERT INTO mcpGrant (id,server,origin,client,callback,challenge,principal,identity,created,expires)
    VALUES ('g','customer','https://dev.pixea.sk','fixture','fixture','fixture','g:fixture','digest',1,2);
    INSERT INTO mcpReview (id,grantId,tool,expires,state) VALUES ('r','g','checkout',2,'waiting');
    INSERT INTO mcpDraft (grantId,topic,payload,expires) VALUES ('g','checkout:c','encrypted',2)`);
  const update = files.find((f) => f.name === "0021_mcp_connections.sql");
  db.exec(update.sql);
  db.exec(files.find((f) => f.name === "0022_mcp_drafts.sql").sql);
  assert.equal(db.prepare("SELECT count(*) n FROM mcpDraft").get().n, 1);
  assert.equal(
    db.prepare("SELECT count(*) n FROM mcpReview WHERE grantId='g'").get().n,
    1,
  );
  db.exec("DELETE FROM mcpGrant WHERE id='g'");
  assert.equal(db.prepare("SELECT count(*) n FROM mcpDraft").get().n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM mcpReview").get().n, 0);
});

test("production beta removal clears only its grants, reviews and drafts on upgrade", (t) => {
  const { db, apply } = setup(t);
  const beta = files.findIndex((f) => f.name === "0026_mcp_beta.sql");
  assert(beta > 0);
  files.slice(1, beta).forEach(apply);
  db.exec(`INSERT INTO user(id,email,emailVerified) VALUES ('buyer','tester@example.invalid',1);
    INSERT INTO mcpGrant (id,server,origin,client,callback,challenge,principal,identity,created,expires)
      VALUES ('old','customer','https://dev.pixea.sk','fixture','fixture','fixture','u:buyer','digest',1,2)`);
  apply(files[beta]);
  assert.equal(
    db.prepare("SELECT betaUserId FROM mcpGrant WHERE id='old'").get()
      .betaUserId,
    null,
  );
  db.exec(`INSERT INTO mcpBeta(userId,email) SELECT id,email FROM user WHERE id='buyer';
    INSERT INTO mcpGrant (id,server,origin,client,callback,challenge,principal,identity,created,expires,betaUserId)
      VALUES ('live','customer','https://pixea.sk','fixture','fixture','fixture','u:buyer','digest',1,2,'buyer');
    INSERT INTO mcpReview (id,grantId,tool,expires,state) VALUES ('r','live','checkout',2,'waiting');
    INSERT INTO mcpDraft (grantId,topic,payload,expires) VALUES ('live','checkout:c','encrypted',2);
    DELETE FROM mcpBeta WHERE userId='buyer'`);
  assert.equal(db.prepare("SELECT count(*) n FROM mcpReview").get().n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM mcpDraft").get().n, 0);
  assert.deepEqual(
    db
      .prepare("SELECT id FROM mcpGrant")
      .all()
      .map((row) => row.id),
    ["old"],
  );
  assert.equal(db.prepare("SELECT count(*) n FROM user").get().n, 1);
});

test("MFA storage leaves existing logins and connections unchanged for the current Worker", async (t) => {
  const { db, apply, run } = setup(t);
  const position = files.findIndex(
    (file) => file.name === "0028_account_mfa.sql",
  );
  assert(position > drop);
  files.slice(1, position).forEach(apply);
  db.exec(`INSERT INTO user(id,email,emailVerified,roles) VALUES ('owner','test@example.invalid',1,json_array('customer','admin'));
    INSERT INTO session(sessionToken,userId,expires) VALUES ('prior','owner',9999999999999);
    INSERT INTO mcpGrant(id,server,origin,client,callback,challenge,principal,identity,created,expires)
      VALUES ('v2.prior','admin','https://dev.pixea.sk','fixture','fixture','fixture','u:owner','digest',1,9999999999999)`);
  const throughMfa = files.slice(0, position + 1);
  await run(() => apply(files[position]), throughMfa);
  await run(undefined, throughMfa);
  assert.deepEqual(
    Object.values(
      db
        .prepare(
          "SELECT userId,expires,signedInAt,mfaAt,mfaMethod FROM session WHERE sessionToken='prior'",
        )
        .get(),
    ),
    ["owner", 9999999999999, null, null, null],
  );
  assert.deepEqual(
    Object.values(
      db
        .prepare(
          "SELECT principal,created,expires,mfaMethod FROM mcpGrant WHERE id='v2.prior'",
        )
        .get(),
    ),
    ["u:owner", 1, 9999999999999, null],
  );
  assert.equal(db.prepare("SELECT count(*) n FROM mfaFactor").get().n, 0);
  db.exec(
    "INSERT INTO session(sessionToken,userId,expires) VALUES ('another','owner',9999999999999)",
  );
  assert.equal(db.prepare("SELECT count(*) n FROM session").get().n, 2);
});
