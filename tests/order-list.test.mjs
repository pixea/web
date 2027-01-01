import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  customerFacts,
  neighbours,
  orderList,
  stageCounts,
} from "../src/shop/order-list.ts";
import { readNote, writeNote } from "../src/shop/staff-note.ts";

test("the order list filters by stage, product, delivery and payment", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  const add = (id, status, extra = {}) =>
    db
      .prepare(
        `INSERT INTO "order"(id,reference,email,status,paid,total,snapshot,created,cancelledAt)
        VALUES(?1,?1,'a@example.invalid',?2,?3,1000,?4,?5,?6)`,
      )
      .bind(
        id,
        status,
        Number(!!extra.paid),
        JSON.stringify({
          lines: (extra.products ?? ["p"]).map((productId) => ({
            item: { productId, size: { dimensions: [100, 150] } },
            name: { sk: productId, en: productId },
            quantity: 2,
          })),
          checkout: {
            payment: extra.payment ?? "transfer",
            delivery: extra.delivery ?? "courier",
          },
        }),
        `2026-01-0${id}T00:00:00Z`,
        extra.cancelled ? 1 : null,
      )
      .run();
  await add("1", "processed", { paid: true });
  await add("2", "new", { products: ["q", "p"] });
  await add("3", "new", { payment: "collection", delivery: "zbox" });
  await add("4", "delivered", { paid: true });
  await add("5", "new", { cancelled: true });
  await db
    .prepare(`INSERT INTO "order"(id,email) VALUES('cart','x@example.invalid')`)
    .run();
  const ids = async (filters, options) =>
    (await orderList(db, { tab: "open", ...filters }, "sk", options)).rows
      .map(({ id }) => id)
      .join();
  assert.equal(await ids({}), "2,3,1");
  assert.equal(await ids({ tab: "new" }), "2,3");
  assert.equal(await ids({ tab: "delivered" }), "4");
  assert.equal(await ids({ tab: "cancelled" }), "5");
  assert.equal(await ids({ product: "q" }), "2");
  assert.equal(await ids({ delivery: "zbox" }), "3");
  assert.equal(await ids({ payment: "unpaid" }), "2,3");
  assert.equal(await ids({ payment: "collection" }), "3");
  assert.equal(await ids({}, { page: 2, size: 2 }), "1");
  const { rows, next } = await orderList(db, { tab: "open" }, "sk", {
    size: 1,
  });
  assert.equal(next, true);
  assert.deepEqual(
    [rows[0].pieces, rows[0].more, rows[0].size, rows[0].photo],
    [4, 1, [100, 150], false],
  );
  assert.deepEqual(await stageCounts(db), { open: 3, new: 2, processed: 1 });
  assert.deepEqual(
    await neighbours(db, { id: "2", created: "2026-01-02T00:00:00Z" }),
    { previous: "1", next: "3" },
  );
  assert.deepEqual(
    await customerFacts(db, { userId: null, email: "a@example.invalid" }),
    { orders: 4, paid: 2000 },
  );

  const subject = { order: "1" };
  const first = await writeNote(db, subject, "Pozor", 0, "admin");
  assert.ok(first);
  assert.equal(await writeNote(db, subject, "x", 0, "b"), undefined);
  assert.ok(await writeNote(db, subject, "Hotovo", first, "admin"));
  assert.equal(await writeNote(db, subject, "x", first, "b"), undefined);
  assert.equal((await readNote(db, subject)).body, "Hotovo");
  assert.equal(await writeNote(db, { user: "nobody" }, "x", 0, "b"), undefined);
});
