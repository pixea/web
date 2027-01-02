import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { reportMisprint, startJobs } from "../src/shop/print-queue.ts";
import {
  changeStock,
  forecast,
  runningLow,
  stockReport,
  wasted,
} from "../src/shop/stock.ts";

const day = 86_400_000;
const now = Date.parse("2026-01-29T12:00:00Z");
const ago = (days) => now - days * day;
const paper = { name: "Papier", unit: "m" };
let requests = 0;

async function fixture(t) {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db
    .prepare(
      `INSERT INTO product(id,name,status,materialRules)
      VALUES('p','{"sk":"Foto","en":"Photo"}','active',?)`,
    )
    .bind(
      JSON.stringify([{ ...paper, quantity: 1, unitCost: 0.5, choices: [] }]),
    )
    .run();
  const record = (quantity) => [
    { itemId: "a", cents: 1, entries: [{ ...paper, quantity, unitCost: 0.5 }] },
  ];
  const add = (id, quantity, { status = "processed", actual } = {}) =>
    db
      .prepare(
        `INSERT INTO "order"(id,email,total,reference,status,paid,created,updated,snapshot,materialEstimates,materialActuals)
        VALUES(?,'buyer@example.invalid',1,?,?,1,'2026-01-01','2026-01-01',?,?,?)`,
      )
      .bind(
        id,
        "ref-" + id,
        status,
        JSON.stringify({
          lines: [
            {
              item: {
                id: "a",
                size: { dimensions: [100, 150] },
                files: { items: [{ id: "f", name: "f.jpg" }] },
              },
              quantity: 10,
              perPhoto: true,
            },
          ],
          checkout: { payment: "transfer" },
        }),
        JSON.stringify(record(quantity)),
        status === "new" ? null : JSON.stringify(record(actual ?? quantity)),
      )
      .run();
  const change = (input, at = now) =>
    changeStock(
      db,
      { request: "request-" + ++requests, ...input },
      "admin",
      at,
    );
  const count = (quantity, at) =>
    change({ kind: "count", items: [{ ...paper, quantity }] }, at);
  const row = async () => (await stockReport(db, now))[0];
  return { db, add, change, count, row };
}
const key = (orderId) => ({ orderId, itemId: "a" });

test("stock follows counts, deliveries and prints that really started", async (t) => {
  const { db, add, change, count, row } = await fixture(t);
  assert.equal((await row()).remaining, null);
  assert.equal(await runningLow(db, now), 0);
  await add("before", 7);
  await startJobs(db, [key("before")], ago(3));
  await count(100, ago(2));
  assert.equal((await row()).remaining, 100, "used before the count");

  await add("waiting", 20);
  await add("new", 5, { status: "new" });
  let stock = await row();
  assert.equal(stock.remaining, 100);
  assert.equal(stock.reserved, 25);
  await startJobs(db, [key("waiting")], ago(1));
  stock = await row();
  assert.equal(stock.remaining, 80);
  assert.equal(stock.reserved, 5);
  assert.equal(stock.weekly, 27);

  const items = [{ ...paper, quantity: 50.5, unitCost: 0.6 }];
  const delivery = { kind: "delivery", request: "same-request", items };
  assert.ok(await change(delivery));
  assert.ok(await change(delivery), "sent twice");
  stock = await row();
  assert.equal(stock.remaining, 130.5);
  assert.equal(stock.unitCost, 0.6);
  assert.deepEqual(stock.products, [
    { id: "p", name: { sk: "Foto", en: "Photo" } },
  ]);
  await count(10);
  assert.equal((await row()).remaining, 10);
});

test("spoiled prints use material unless staff recorded the real usage", async (t) => {
  const { db, add, count, row } = await fixture(t);
  await count(100, ago(5));
  await add("estimated", 20);
  await add("recorded", 20, { actual: 30 });
  await startJobs(db, [key("estimated"), key("recorded")], ago(1));
  for (const id of ["estimated", "recorded"])
    assert.ok(
      await reportMisprint(
        db,
        { ...key(id), photo: "f", copies: 2, reason: "Pruh" },
        now - 1000,
      ),
    );
  // 20 + 2 of 10 copies again, and 30 as recorded.
  assert.equal((await row()).remaining, 46);
  assert.deepEqual(await wasted(db, ago(1), now), {
    spoiled: 200,
    cancelled: 0,
    prints: 2,
  });
  await db
    .prepare(`UPDATE "order" SET cancelledAt=? WHERE id='recorded'`)
    .bind(now - 500)
    .run();
  await add("untouched", 9);
  await db
    .prepare(`UPDATE "order" SET cancelledAt=? WHERE id='untouched'`)
    .bind(now - 500)
    .run();
  assert.equal((await wasted(db, ago(1), now)).cancelled, 1500);
  const stock = await row();
  assert.equal(stock.remaining, 46, "what was printed is gone");
  assert.equal(stock.reserved, 0);
});

test("an order on its way counts until it arrives", async (t) => {
  const { db, add, change, count, row } = await fixture(t);
  await add("big", 30);
  await count(10);
  assert.ok(
    await change({
      kind: "supply",
      ...paper,
      supplier: "Vzor",
      leadDays: 3,
      pack: 25,
    }),
  );
  let stock = await row();
  assert.deepEqual([stock.low, stock.days, stock.buy], [true, 0, 25]);
  assert.equal(await runningLow(db, now), 1);
  await change({ kind: "ordered", items: [{ ...paper, quantity: 50 }] });
  stock = await row();
  assert.deepEqual([stock.buy, stock.ordered], [0, 50]);
  assert.equal(stock.supplier, "Vzor");
  assert.equal(await runningLow(db, now), 0);
  const arrive = (quantity) =>
    change({
      kind: "delivery",
      items: [{ ...paper, quantity, unitCost: null }],
    });
  await arrive(20);
  assert.equal((await row()).ordered, 30);
  await arrive(30);
  stock = await row();
  assert.deepEqual([stock.ordered, stock.orderedAt], [null, null]);
  assert.equal(stock.remaining, 60);
});

test("wrong numbers are refused", async (t) => {
  const { db, change, row } = await fixture(t);
  for (const input of [
    { kind: "count", items: [] },
    { kind: "count", items: [{ ...paper, quantity: -1 }] },
    { kind: "count", items: [{ ...paper, quantity: 0.00001 }] },
    {
      kind: "count",
      items: [
        { ...paper, quantity: 1 },
        { ...paper, quantity: 2 },
      ],
    },
    { kind: "delivery", items: [{ ...paper, quantity: 0, unitCost: null }] },
    { kind: "supply", ...paper, supplier: "", leadDays: -1, pack: null },
    { kind: "else" },
  ])
    assert.equal(await change(input), false);
  assert.equal((await row()).remaining, null);
  assert.equal(await db.prepare("SELECT 1 FROM stockMove").first(), null);
});

test("the forecast rounds up to whole packages", () => {
  const base = {
    remaining: 38,
    reserved: 0,
    recent: 280,
    first: ago(100),
    leadDays: 3,
    pack: 100,
    ordered: null,
    now,
  };
  // Ten a day: three days of delivery and four weeks after it.
  assert.deepEqual(forecast(base), {
    weekly: 70,
    days: 3,
    low: true,
    buy: 300,
  });
  assert.equal(forecast({ ...base, pack: null }).buy, 272);
  assert.equal(forecast({ ...base, remaining: 400 }).low, false);
  assert.equal(forecast({ ...base, recent: 0 }).days, null);
});
