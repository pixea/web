import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { marginReport, margin, pageSize } from "../src/shop/margin.ts";
import { job, print, cost, credit } from "./fixtures/margin.mjs";

const date = "2026-03-29";
const filter = { from: date, to: date };
async function setup(t) {
  const { db, close } = await startShop();
  t.after(close);
  let reference = 2600000000;
  const add = (id, lines, options = {}) =>
    job(db, id, lines, {
      supplyDate: date,
      reference: String(reference++),
      ...options,
    });
  const read = (query = {}) => marginReport(db, "sk", { ...filter, ...query });
  return { db, add, read };
}

test("supply date selects discounted sales independently of payment, submission, advances and fees", async (t) => {
  const { db, add, read } = await setup(t);
  const items = [
    { ...print("print", 5000), beforeReward: 6000 },
    print("fine", 0),
  ];
  assert.equal(await read({ to: "2026-02-31" }), undefined);
  assert.equal(await read({ from: "2026-04-04" }), undefined);
  await add("before", items, { supplyDate: "2026-03-28" });
  await add("after", items, { supplyDate: "2026-03-30" });
  await add("advance", items, { paid: true, advance: true, supplyDate: null });
  await add("open", items, { supplyDate: null, created: date + "T09:00:00Z" });
  await add("start", items, {
    estimates: [cost("print", 1750)],
    actuals: [cost("print", 2000)],
    deliveryFee: 400,
    paymentFee: 200,
  });
  const report = await read();
  assert.deepEqual(
    report.orders.map((o) => o.id),
    ["start"],
  );
  assert.equal(report.total.revenue, 5000);
  assert.equal(report.total.estimated, 1750);
  assert.equal(report.total.actual, 2000);
  assert.equal(report.total.recorded, 1);
  assert.equal(margin(report.total), null);
  const prints = await read({ product: "print" });
  assert.equal(prints.total.items, 1);
  assert.deepEqual(margin(prints.total), { cents: 3000, ratio: 0.6 });
  assert.equal(
    prints.products.find((row) => row.id === "print").label,
    "Fotografie",
  );
  const count = pageSize + 2;
  for (let i = 0; i < count; i++)
    await add("extra-" + i, [print("print", 100)], {
      actuals: [cost("print", 90)],
      paid: i === 0,
      advance: i === 0,
    });
  const all = await read();
  assert.equal(all.total.legacy, count);
  assert.equal(all.orders.length, pageSize + 1);
  assert.equal(all.total.items, count + 2);
  assert.equal(all.total.actual, 2000 + 90 * count);
  const next = await read({ page: "2" });
  assert.equal(next.orders.length, 3);
  assert.deepEqual(next.total, all.total);
  const missing = await read({ missing: "1" });
  assert.deepEqual(missing.total, all.total);
  assert.deepEqual(missing.products, all.products);
  assert.deepEqual(
    missing.orders.map((row) => row.id),
    ["start"],
  );
  assert.deepEqual((await read({ missing: "1", product: "print" })).orders, []);
  assert.equal(
    (await read({ missing: "1", product: "fine" })).total.actual,
    null,
  );
  await db
    .prepare('UPDATE "order" SET materialActuals=? WHERE id=?')
    .bind(JSON.stringify([cost("print", 2000), cost("fine", 0)]), "start")
    .run();
  const complete = await read();
  assert.deepEqual(margin(complete.total), {
    cents: 3000 + 10 * count,
    ratio: (3000 + 10 * count) / (5000 + 100 * count),
  });
  const fine = await read({ product: "fine" });
  assert.equal(fine.total.actual, 0);
  assert.equal(fine.total.estimated, null);
  assert.deepEqual(margin(fine.total), { cents: 0, ratio: null });
});

test("credits stay in the supply period and are never duplicated or guessed across products or fees", async (t) => {
  const { db, add, read } = await setup(t);
  const supply = await add(
    "one",
    [print("print", 2000), print("print", 3000, "extra")],
    { actuals: [cost("print", 500), cost("extra", 1500)] },
  );
  const note = await credit(db, supply, 4800);
  await credit(db, supply, 4500, note);
  const corrected = await read();
  assert.equal(corrected.total.revenue, 4500);
  assert.equal(corrected.total.correction, -500);
  assert.equal(corrected.products[0].revenue, 4500);
  assert.equal(margin(corrected.total).cents, 2500);
  assert.equal(
    (await read({ from: "2026-04-01", to: "2026-04-30" })).total.items,
    0,
  );
  const mixed = await add(
    "mixed",
    [print("print", 1000), print("fine", 2000)],
    { actuals: [cost("print", 100), cost("fine", 200)] },
  );
  await credit(db, mixed, 2500);
  const report = await read();
  assert.equal(report.total.revenue, 7000);
  assert.equal(report.total.correction, -1000);
  assert.equal(report.total.actual, 2300);
  assert.equal(margin(report.total).cents, 4700);
  for (const product of report.products) {
    assert.equal(product.revenue, null);
    assert.equal(margin(product), null);
    assert.equal((await read({ product: product.id })).total.revenue, null);
  }
  const fees = await add("fees", [print("print", 1000)], {
    deliveryFee: 200,
    paymentFee: 50,
    actuals: [cost("print", 150)],
  });
  const ambiguous = await credit(db, fees, 1150);
  const partial = await read();
  assert.equal(partial.total.revenue, null);
  assert.equal(margin(partial.total), null);
  assert.equal(
    partial.orders.find((row) => row.id === "fees").correction,
    null,
  );
  await credit(db, fees, 0, ambiguous);
  const full = await read();
  assert.equal(full.total.revenue, 7000);
  assert.deepEqual(margin(full.orders.find((row) => row.id === "fees")), {
    cents: -150,
    ratio: null,
  });
  assert.equal(full.waste.jobs, 0);
});

test("only recorded usage on cancellations before supply counts as waste, by Bratislava cancellation day", async (t) => {
  const { db, add, read } = await setup(t);
  const cancel = (id, when, actuals) =>
    add(id, [print("fine", 100), print("print", 500)], {
      supplyDate: null,
      cancelledAt: Date.parse(when),
      actuals,
      estimates: [cost("fine", 200)],
    });
  await cancel("early", "2026-03-28T22:59:59.999Z", [cost("fine", 500)]);
  await cancel("next", "2026-03-29T22:00:00.000Z", [cost("fine", 500)]);
  await cancel("only-estimate", "2026-03-29T12:00:00.000Z");
  await cancel("start", "2026-03-28T23:00:00.000Z", [
    cost("fine", 120),
    cost("print", 300),
  ]);
  await cancel("end", "2026-03-29T21:59:59.999Z", [cost("fine", 0)]);
  const only = await read({ waste: "1" });
  assert.equal(only.total.items, 0);
  assert.equal(only.waste.actual, 420);
  assert.equal(only.waste.jobs, 2);
  assert.deepEqual(
    only.cancelled.map((row) => row.id),
    ["end", "start"],
  );
  assert.deepEqual(only.orders, []);
  assert.equal(only.options.length, 2);
  await add("sold", [print("print", 5000)], { actuals: [cost("print", 1000)] });
  const sales = await read();
  assert.equal(sales.total.revenue, 5000);
  assert.equal(sales.total.actual, 1000);
  assert.equal(margin(sales.total).cents, 4000);
  assert.deepEqual(sales.waste, only.waste);
  const selected = await read({ waste: "1", product: "print" });
  assert.equal(selected.waste.actual, 300);
  assert.equal(selected.waste.jobs, 1);
  await db
    .prepare('UPDATE "order" SET materialActuals=? WHERE id=?')
    .bind(JSON.stringify([cost("print", 10), cost("print", 30)]), "sold")
    .run();
  assert.equal(margin((await read()).total), null);
  await db
    .prepare(
      "UPDATE \"order\" SET snapshot=json_set(snapshot,'$.lines[0].cents',50) WHERE id=?",
    )
    .bind("sold")
    .run();
  const inconsistent = await read();
  assert.equal(inconsistent.total.unmatched, 1);
  assert.equal(inconsistent.total.revenue, null);
});

test("linked credits reduce exactly the selected print lines and never deduct fee credits from sales", async (t) => {
  const { db, add, read } = await setup(t);
  const invoice = await add(
    "split",
    [
      print("print", 2000, "a"),
      print("print", 3000, "b"),
      print("fine", 1000, "c"),
    ],
    {
      deliveryFee: 500,
      paymentFee: 150,
      actuals: [cost("a", 500), cost("b", 400), cost("c", 100)],
    },
  );
  const allocation = (id, data) =>
    db
      .prepare(
        "UPDATE invoice SET snapshot=json_set(snapshot,'$.allocation',json(?)) WHERE id=?",
      )
      .bind(
        JSON.stringify({
          version: 1,
          products: [],
          deliveryCents: 0,
          paymentCents: 0,
          ...data,
        }),
        id,
      )
      .run();
  const first = await credit(db, invoice, 6250, invoice, {
    version: 1,
    products: [],
    deliveryCents: 300,
    paymentCents: 100,
  });
  assert.equal((await read()).total.revenue, 6000);
  const parts = {
    version: 1,
    paymentCents: 0,
    products: [
      { itemId: "a", productId: "print", cents: 100 },
      { itemId: "b", productId: "print", cents: 400 },
      { itemId: "c", productId: "fine", cents: 200 },
    ],
    deliveryCents: 200,
  };
  const second = await credit(db, invoice, 5350, first, parts);
  const report = await read();
  assert.equal(report.total.revenue, 5300);
  assert.equal(report.total.correction, -700);
  assert.equal((await read({ product: "print" })).total.correction, -500);
  assert.equal((await read({ product: "fine" })).total.correction, -200);
  assert.equal(report.total.actual, 1000);
  assert.equal(margin(report.total).cents, 4300);
  assert.equal((await read({ product: "print" })).total.revenue, 4500);
  assert.equal((await read({ product: "fine" })).total.revenue, 800);
  for (const invalid of [
    { ...parts, deliveryCents: 199 },
    { ...parts, version: 2 },
    { ...parts, products: ["unknown"] },
    { ...parts, products: [{ itemId: "a", productId: "fine", cents: 700 }] },
    {
      ...parts,
      products: [{ itemId: "wrong", productId: "print", cents: 700 }],
    },
    {
      ...parts,
      products: [
        { itemId: "a", productId: "print", cents: 100 },
        { itemId: "a", productId: "print", cents: 600 },
      ],
    },
    { ...parts, deliveryCents: 125, paymentCents: 75 },
  ]) {
    await allocation(second.id, invalid);
    const mismatch = await read();
    assert.equal(mismatch.total.unmatched, 1);
    assert.equal(mismatch.total.revenue, null);
    assert.equal(margin(mismatch.total), null);
  }
});
