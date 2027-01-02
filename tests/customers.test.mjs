import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  customerDetail,
  customerList,
  inGroup,
} from "../src/shop/customers.ts";

test("customers are summed from their accepted orders", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  const now = Date.parse("2026-06-20T00:00:00Z");
  for (const [id, roles] of [
    ["a", ["customer", "photographer"]],
    ["b", ["customer", "admin"]],
  ])
    await db
      .prepare("INSERT INTO user(id,email,roles,created) VALUES(?,?,?,'2026-01-01T00:00:00Z')")
      .bind(id, id + "@example.invalid", JSON.stringify(roles))
      .run();
  const add = (id, paid, created, extra = {}) =>
    db
      .prepare(
        `INSERT INTO "order"(id,reference,email,userId,status,paid,total,settledCents,snapshot,created,cancelledAt)
        VALUES(?1,?1,'a@example.invalid','a',?2,?3,1000,?4,?5,?6,?7)`,
      )
      .bind(
        id,
        extra.status ?? "new",
        paid,
        extra.settled ?? null,
        JSON.stringify({
          lines: [
            {
              item: { productId: extra.product ?? "p" },
              name: { sk: extra.product ?? "p", en: "P" },
            },
          ],
          checkout: { payment: extra.payment ?? "transfer" },
        }),
        created,
        extra.cancelled ? 1 : null,
      )
      .run();
  await add("1", 1, "2026-01-01T00:00:00Z", { settled: 800 });
  await add("2", 0, "2026-06-01T00:00:00Z");
  await add("3", 0, "2026-06-19T00:00:00Z", { product: "q" });
  await add("4", 0, "2026-06-01T00:00:00Z", { payment: "collection" });
  await add("5", 0, "2026-06-01T00:00:00Z", { cancelled: true });

  const [a, b] = await customerList(db);
  assert.deepEqual(
    [a.id, a.orders, a.paid, a.last],
    ["a", 4, 800, "2026-06-19T00:00:00Z"],
  );
  assert.equal(b.orders, 0);
  const member = (customer, at = now) =>
    ["all", "pro", "returning", "quiet", "team"].filter((group) =>
      inGroup(customer, group, at),
    );
  assert.deepEqual(member(a), ["all", "pro", "returning"]);
  assert.deepEqual(member(b), ["all", "team"]);
  assert.ok(member(a, now + 200 * 86_400_000).includes("quiet"));

  const { totals, favourite, studio } = await customerDetail(db, "a", now);
  // Cash on delivery is not owed before the parcel arrives.
  assert.deepEqual(totals, {
    orders: 4,
    paid: 800,
    paidOrders: 1,
    first: "2026-01-01T00:00:00Z",
    owed: 2000,
    late: 1000,
  });
  assert.equal(favourite.sk, "p");
  assert.equal(studio, undefined);
  assert.equal((await customerDetail(db, "b", now)).totals.owed, 0);
});
