import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  isLate,
  paymentOverview,
  remindDays,
  reminderFor,
  sameAmount,
  samePerson,
} from "../src/shop/payments.ts";

test("payments list what is owed and remind nobody twice", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  const now = Date.parse("2026-06-30T10:00:00Z");
  const add = (id, total, payment, more = {}) =>
    db
      .prepare(
        `INSERT INTO "order"(id,reference,email,total,paid,cancelledAt,snapshot,created) VALUES(?1,?1,'a@example.invalid',?2,?3,?4,?5,'2026-06-20T00:00:00Z')`,
      )
      .bind(
        id,
        total,
        more.paid ?? 0,
        more.cancelled ?? null,
        JSON.stringify({ locale: "en", total, checkout: { payment } }),
      )
      .run();
  await add("1", 100, "transfer");
  await add("2", 100, "collection");
  await add("3", 100, "transfer", { paid: 1 });
  await add("4", 100, "transfer", { cancelled: 1 });
  await add("5", 200, "transfer");
  const move = (id, reason, orderId, reviewed) =>
    db
      .prepare(
        "INSERT INTO bankMovement(id,source,booked,cents,currency,reason,orderId,reviewed) VALUES(?,'fio','2026-06-21T00:00:00Z',100,'EUR',?,?,?)",
      )
      .bind(id, reason, orderId, reviewed)
      .run();
  await move("fio:1", "unknown", null, null);
  await move("fio:2", "partial", "5", null);
  await move("fio:3", "matched", "3", null);
  await move("fio:4", "unknown", null, "2026-06-22T00:00:00Z");

  const all = await paymentOverview(db);
  assert.deepEqual(
    all.assign.map(({ id }) => id),
    ["fio:1", "fio:2"],
  );
  assert.deepEqual(
    all.unpaid.map(({ id }) => id),
    ["1", "2", "5"],
  );
  assert.deepEqual(all.owed, { orders: 3, cents: 400 });
  assert.equal(all.recent.length, 4);
  assert.deepEqual(await sameAmount(db, 100), {
    references: ["1"],
    named: null,
  });
  await add("6", 100, "transfer");
  await db
    .prepare(
      `UPDATE "order" SET snapshot=json_set(snapshot,'$.checkout.recipient','Ján Kováč') WHERE id='6'`,
    )
    .run();
  assert.deepEqual(await sameAmount(db, 100, "KOVAC JAN"), {
    references: ["1", "6"],
    named: "6",
  });
  assert.ok(samePerson("Kováč, Ján Ing.", "Jan Kovac"));
  assert.ok(!samePerson("Kováč", "Ján Kováč"));
  assert.ok(!samePerson("Anna Kováčová", "Ján Kováč"));
  assert.ok(!samePerson(null, ""));
  assert.ok(isLate("2026-06-20T00:00:00Z", now));

  const first = await reminderFor(db, "1", now);
  assert.match(first.body, /order 1 yet/);
  assert.match(first.nonce, /^[a-f0-9]{8}-[a-f0-9]{4}-8/);
  assert.equal((await reminderFor(db, "1", now)).nonce, first.nonce);
  // Cash, paid, cancelled, and one whose transfer is being looked at.
  for (const id of ["2", "3", "4", "5", "none"])
    assert.equal(await reminderFor(db, id, now), undefined, id);
  await db
    .prepare(
      `INSERT INTO outbox(id,orderId,staff,status,revision,subject,created) VALUES('note-1','1',0,'new',0,?,?)`,
    )
    .bind(first.subject, new Date(now).toISOString())
    .run();
  assert.equal(await reminderFor(db, "1", now + 86_400_000), undefined);
  assert.ok(await reminderFor(db, "1", now + remindDays * 86_400_000 + 1));
});
