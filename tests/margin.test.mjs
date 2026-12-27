import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { marginReport, margin, pageSize } from "../src/shop/margin.ts";

test("the full period uses net product revenue, Bratislava dates and confirmed costs", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const statement =
    db.prepare(`INSERT INTO "order" (id,created,reference,email,total,snapshot,materialEstimates,materialActuals)
    VALUES(?,?,?,'shop@example.invalid',?,?,?,?)`);
  const lines = [
    {
      item: { id: "a", productId: "print" },
      name: { en: "Print", sk: "Fotografia" },
      originalCents: 6000,
      cents: 5000,
    },
    {
      item: { id: "b", productId: "panel" },
      name: { en: "Panel", sk: "Panel" },
      cents: 0,
    },
  ];
  const costs = (id, cents) => ({ itemId: id, cents });
  function order(id, created, lines, estimates, actuals) {
    const total = lines.reduce((n, line) => n + line.cents, 0) + 600;
    return statement.bind(
      id,
      created,
      id,
      total,
      JSON.stringify({ total, deliveryFee: 400, paymentFee: 200, lines }),
      estimates ? JSON.stringify(estimates) : null,
      actuals ? JSON.stringify(actuals) : null,
    );
  }
  const filter = { from: "2026-03-29", to: "2026-03-29" };
  assert.equal(
    await marginReport(db, "en", { ...filter, to: "2026-02-31" }),
    undefined,
  );
  await db.batch([
    order("before", "2026-03-28T22:59:59.999Z", lines),
    order(
      "start",
      "2026-03-28T23:00:00.000Z",
      lines,
      [costs("a", 1750)],
      [costs("a", 2000)],
    ),
    order("next-day", "2026-03-29T22:00:00.000Z", lines),
  ]);
  let report = await marginReport(db, "en", filter);
  assert.equal(report.orders.length, 1);
  assert.equal(report.total.revenue, 5000);
  assert.equal(report.total.actual, 2000);
  assert.equal(report.total.estimated, 1750);
  assert.equal(report.total.recorded, 1);
  assert.equal(margin(report.total), null);
  let prints = await marginReport(db, "sk", { ...filter, product: "print" });
  assert.equal(prints.total.items, 1);
  assert.deepEqual(margin(prints.total), { cents: 3000, ratio: 0.6 });
  assert.equal(
    prints.products.find((row) => row.id === "print").label,
    "Fotografia",
  );

  const count = pageSize + 2;
  await db.batch([
    ...Array.from({ length: count }, (_, i) =>
      order(
        "extra-" + i,
        "2026-03-29T21:59:59.999Z",
        [{ ...lines[0], cents: 100 }],
        null,
        [costs("a", 90)],
      ),
    ),
    db
      .prepare('UPDATE "order" SET materialActuals=? WHERE id=?')
      .bind(JSON.stringify([costs("a", 2000), costs("b", 0)]), "start"),
  ]);
  report = await marginReport(db, "en", filter);
  assert.equal(report.total.legacy, count);
  assert.equal(report.orders.length, pageSize + 1);
  assert.equal(report.total.items, count + 2);
  assert.equal(report.total.actual, 2000 + 90 * count);
  assert.deepEqual(margin(report.total), {
    cents: 3000 + 10 * count,
    ratio: (3000 + 10 * count) / (5000 + 100 * count),
  });
  const next = await marginReport(db, "en", { ...filter, page: "2" });
  assert.equal(next.orders.length, 3);
  assert.deepEqual(next.total, report.total);
  const panel = await marginReport(db, "en", { ...filter, product: "panel" });
  assert.equal(panel.total.actual, 0);
  assert.equal(panel.total.estimated, null);
  assert.deepEqual(margin(panel.total), { cents: 0, ratio: null });

  await db
    .prepare('UPDATE "order" SET materialActuals=? WHERE id=?')
    .bind(JSON.stringify([costs("a", 2000)]), "start")
    .run();
  const all = await marginReport(db, "en", filter);
  const missing = await marginReport(db, "en", { ...filter, missing: "1" });
  assert.deepEqual(missing.total, all.total);
  assert.deepEqual(missing.products, all.products);
  assert.deepEqual(
    missing.orders.map((row) => row.id),
    ["start"],
  );
  assert.equal(missing.orders[0].recorded, 1);
  assert.equal(margin(missing.total), null);
  const complete = await marginReport(db, "en", {
    ...filter,
    missing: "1",
    product: "print",
  });
  assert.deepEqual(complete.orders, []);
  assert.deepEqual(margin(complete.total), margin(report.total));
  const unfinished = await marginReport(db, "en", {
    ...filter,
    missing: "1",
    product: "panel",
  });
  assert.deepEqual(
    unfinished.orders.map((row) => row.id),
    ["start"],
  );
  assert.equal(unfinished.total.actual, null);
  assert.equal(margin(unfinished.total), null);
});
