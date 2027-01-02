import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  finishJob,
  inProduction,
  materialNeeds,
  printed,
  printOrder,
  printQueue,
  reopenJob,
  reportMisprint,
  resolveMisprint,
  startJobs,
} from "../src/shop/print-queue.ts";

const line = (id, quantity = 2) => ({
  item: {
    id,
    size: { dimensions: [100, 150] },
    files: { items: [{ id: id + "-photo", name: id + ".jpg" }] },
  },
  quantity,
  perPhoto: true,
});
const at = (hour) => Date.parse(`2026-01-05T${hour}:00:00Z`);

async function fixture(t) {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  const add = (id, values = {}) => {
    const { status = "processed", paid = 1, lines = [line("a")] } = values;
    return db
      .prepare(
        `INSERT INTO "order"(id,email,total,reference,status,paid,created,updated,snapshot,materialEstimates)
        VALUES(?,'buyer@example.invalid',1,?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        "ref-" + id,
        status,
        paid,
        values.created ?? "2026-01-04T08:00:00Z",
        "2026-01-04T09:00:00Z",
        JSON.stringify({ lines, checkout: { payment: "transfer" } }),
        JSON.stringify(values.estimates ?? []),
      )
      .run();
  };
  const states = async (id) =>
    (await printOrder(db, id)).jobs.map(({ state }) => state);
  return { db, add, states };
}

test("items move from waiting to done and the order is complete after the last one", async (t) => {
  const { db, add, states } = await fixture(t);
  await add("one", { lines: [line("a"), line("b")] });
  await add("new", { status: "new" });
  const a = { orderId: "one", itemId: "a" };
  const b = { orderId: "one", itemId: "b" };
  assert.equal(await finishJob(db, a), false, "not started yet");
  assert.equal(await startJobs(db, [{ orderId: "one", itemId: "x" }]), false);
  assert.equal(await startJobs(db, [{ orderId: "new", itemId: "a" }]), false);
  assert.equal(await startJobs(db, []), false);
  assert.ok(await startJobs(db, [a, b], at("08")));
  assert.ok(await startJobs(db, [a], at("09")), "starting twice is harmless");
  assert.deepEqual(await states("one"), ["printing", "printing"]);
  assert.ok(await finishJob(db, a, at("10")));
  assert.equal(await finishJob(db, a), false);
  assert.ok(await startJobs(db, [a]), "a finished item stays finished");
  assert.deepEqual(await states("one"), ["done", "printing"]);
  assert.equal(printed(await printOrder(db, "one")), false);
  assert.ok(await finishJob(db, b, at("10")));
  assert.ok(printed(await printOrder(db, "one")));
  assert.ok(await reopenJob(db, a));
  assert.equal(await reopenJob(db, a), false);
  assert.deepEqual(await states("one"), ["printing", "done"]);
  assert.equal(await inProduction(db), 1);
});

test("a spoiled print keeps the order back", async (t) => {
  const { db, add } = await fixture(t);
  await add("one");
  const key = { orderId: "one", itemId: "a" };
  const report = { ...key, photo: "a-photo", copies: 1, reason: " Scratch " };
  assert.equal(await reportMisprint(db, report), false, "nothing printed yet");
  await startJobs(db, [key]);
  for (const wrong of [
    { photo: "other" },
    { copies: 0 },
    { copies: 1.5 },
    { reason: "  " },
    { reason: "x".repeat(201) },
    { itemId: "x" },
  ])
    assert.equal(await reportMisprint(db, { ...report, ...wrong }), false);
  assert.ok(await reportMisprint(db, report));
  await finishJob(db, key);
  const order = await printOrder(db, "one");
  assert.equal(order.misprints[0].reason, "Scratch");
  assert.equal(printed(order), false);
  assert.equal(await resolveMisprint(db, order.misprints[0].id), "one");
  assert.equal(await resolveMisprint(db, order.misprints[0].id), null);
  assert.ok(printed(await printOrder(db, "one")));

  // Found while packing. It shows up although the order has moved on.
  await db.prepare(`UPDATE "order" SET status='prepared'`).run();
  assert.equal(await reopenJob(db, key), false);
  assert.ok(await reportMisprint(db, { ...report, photo: null }));
  assert.equal((await printQueue(db, Date.now() + 1e6)).length, 1);
  await db.prepare(`UPDATE "order" SET status='delivery'`).run();
  assert.equal(await reportMisprint(db, report), false);
});

test("a correction holds the order and replaces what was printed before it", async (t) => {
  const { db, add, states } = await fixture(t);
  await add("one", {
    estimates: [
      {
        itemId: "a",
        cents: 1,
        entries: [{ name: "Paper", unit: "m", quantity: 1, unitCost: 1 }],
      },
    ],
  });
  const key = { orderId: "one", itemId: "a" };
  await startJobs(db, [key], at("08"));
  await finishJob(db, key, at("09"));
  await db
    .prepare(
      `INSERT INTO orderCorrection(id,orderId,version,flags) VALUES('c','one',1,'[]')`,
    )
    .run();
  let order = await printOrder(db, "one");
  assert.equal(order.hold, "correction");
  assert.equal(printed(order), false);
  assert.equal(await reopenJob(db, key), false);
  await db
    .prepare("UPDATE orderCorrection SET submittedAt=?,response=?")
    .bind(
      new Date(at("10")).toISOString(),
      JSON.stringify({ snapshot: { lines: [line("a", 7)] } }),
    )
    .run();
  order = await printOrder(db, "one");
  assert.equal(order.hold, undefined);
  assert.ok(order.corrected);
  assert.equal(order.jobs[0].line.quantity, 7);
  assert.equal(order.jobs[0].state, "waiting");
  assert.deepEqual(materialNeeds([order]), { materials: [], unknown: 1 });
  assert.equal(await finishJob(db, key), false);
  assert.ok(await startJobs(db, [key], at("11")));
  assert.deepEqual(await states("one"), ["printing"]);
});

test("the queue holds open work and what was finished today", async (t) => {
  const { db, add } = await fixture(t);
  const paper = (itemId, quantity) => ({
    itemId,
    cents: 1,
    entries: [{ name: "Paper", unit: "m", quantity, unitCost: 1 }],
  });
  await add("late", { created: "2026-01-04T10:00:00Z", paid: 0 });
  await add("early", {
    lines: [line("a"), line("b")],
    estimates: [paper("a", 0.1), paper("b", 0.2)],
  });
  await add("sent", { lines: [line("a")] });
  const sent = { orderId: "sent", itemId: "a" };
  await startJobs(db, [sent], at("08"));
  await finishJob(db, sent, at("09"));
  await db
    .prepare(`UPDATE "order" SET status='prepared' WHERE id='sent'`)
    .run();
  const ids = async (since) =>
    (await printQueue(db, since, at("12"))).map(({ id }) => id);
  assert.deepEqual(await ids(at("00")), ["early", "sent", "late"]);
  assert.deepEqual(await ids(at("10")), ["early", "late"]);
  const orders = await printQueue(db, at("00"), at("12"));
  assert.equal(orders[2].hold, "payment");
  assert.equal(orders[0].since, "2026-01-04T09:00:00Z");
  assert.deepEqual(materialNeeds(orders), {
    materials: [{ name: "Paper", unit: "m", quantity: 0.3 }],
    unknown: 1,
  });
});
