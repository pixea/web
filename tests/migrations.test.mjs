import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrateProduction, migrations } from "../scripts/migrations.mjs";

const files = migrations();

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
    plan = files,
  ) => migrateProduction(request, "prod", write, plan);
  return { db, target, recovery, run, apply };
}

test("upgrade existing records, verify the journal and rerun without writes", async (t) => {
  const { db, run, apply } = setup(t);
  db.exec(`INSERT INTO user(id,email) VALUES('u','test@example.invalid');
    INSERT INTO "order"(id,userId,email,items) VALUES ('o','u','test@example.invalid','["original"]');
    INSERT INTO "guest-cart"(id,content) VALUES ('cart','{"items":["original"]}');
    INSERT INTO product(id) VALUES ('print')`);
  await run(() => files.slice(1).forEach(apply));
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
    files.length,
  );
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
      ...files,
      { name: "0007_drop.sql", sql: "DROP TABLE user;" },
    ]),
    /Coordinate/,
  );
  const changed = structuredClone(files);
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
    run(() => files.slice(1).forEach(apply)),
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
  const beta = files.findIndex((f) => f.name === "0023_mcp_beta.sql");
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
