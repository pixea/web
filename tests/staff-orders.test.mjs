import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrations } from "../scripts/migrations.mjs";
import { pageSize, staffOrders } from "../src/shop/staff-orders.ts";

test("the pending queue reads payment details for only its page, in stable stage order", async (t) => {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const migration of migrations()) sql.exec(migration.sql);
  sql.exec(`
    WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<20000)
    INSERT INTO "order" (id,reference,status,email,total,snapshot,created)
    SELECT 'done-'||n, printf('%010d',n),'delivered','history@example.invalid',1800,
      json_object('id','done-'||n),'2025-12-01T10:00:00Z' FROM seq;
    INSERT INTO "order" (id,reference,status,email,total,snapshot,cancelledAt,created)
      VALUES ('cancelled','cancelled','new','cancelled@example.invalid',100,
        '{"id":"cancelled"}',1,'2026-01-03T07:00:00Z');
    INSERT INTO "order" (id,email) VALUES ('legacy','legacy@example.invalid');
  `);
  const stages = ["new", "processed", "prepared", "delivery"];
  const insert =
    sql.prepare(`INSERT INTO "order" (id,reference,created,status,email,total,snapshot,paid)
    VALUES (?,?,'2026-01-03T08:00:00Z',?,'buyer@example.invalid',1200,?,?)`);
  const ids = [];
  for (const stage of stages) {
    for (let i = 0; i < pageSize + 3; i++) {
      const id = stage + "-" + String(i).padStart(3, "0");
      ids.push(id);
      insert.run(
        id,
        id,
        stage,
        JSON.stringify({
          id,
          checkout: { payment: i % 2 ? "collection" : "transfer" },
        }),
        i % 3 === 0 ? 1 : 0,
      );
    }
  }
  sql.exec(`INSERT INTO orderCorrection(id,orderId,version,submittedAt,flags) VALUES
    ('submitted','new-000',1,'2026-01-10','[]'),
    ('waiting','new-000',2,NULL,'[]'),
    ('returned','new-001',1,'2026-01-12','[]')`);

  const reads = [];
  sql.function("json_extract", (text, path) => {
    assert.equal(path, "$.checkout.payment");
    const { id, checkout } = JSON.parse(text);
    reads.push(id);
    return checkout?.payment ?? null;
  });
  const db = {
    prepare: (query) => ({
      bind: (...params) => ({
        all: () => ({ results: sql.prepare(query).all(...params) }),
      }),
    }),
  };
  const page = async (n, opts = {}) => {
    reads.length = 0;
    const rows = await staffOrders(db, {
      page: n,
      history: false,
      corrections: true,
      ...opts,
    });
    assert.ok(rows.length <= pageSize + 1);
    assert.deepEqual(reads.sort(), rows.map((row) => row.id).sort());
    assert.ok(rows.every((row) => !("snapshot" in row || "email" in row)));
    return rows;
  };
  const first = await page(1);
  assert.equal(first[0].correction, "waiting");
  assert.equal(first[1].correction, "submitted");
  assert.equal(first[1].payment, "collection");
  const actual = [];
  for (let n = 1; n <= Math.ceil(ids.length / pageSize); n++) {
    actual.push(...(await page(n)).slice(0, pageSize).map((row) => row.id));
  }
  assert.deepEqual(actual, ids);
  assert.deepEqual(
    (await page(2, { stage: "prepared" })).map((row) => row.id),
    ["prepared-040", "prepared-041", "prepared-042"],
  );
  sql.exec(`UPDATE "order" SET status='processed' WHERE id='new-000'`);
  assert.equal((await page(1))[0].id, "new-001");
  assert.equal((await page(1, { stage: "processed" }))[0].id, "new-000");
  sql.exec(`UPDATE "order" SET status='delivered' WHERE id='new-000'`);
  const history = await page(1, { history: true });
  assert.equal(history[0].id, "new-000");
  assert.equal(history[0].correction, null);
  assert.equal(history[1].id, "cancelled");
  assert.ok(history.slice(2).every((row) => row.status === "delivered"));
});
