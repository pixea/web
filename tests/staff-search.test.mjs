import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  excerpt,
  foldText,
  recipientOf,
  staffSearch,
} from "../src/shop/staff-search.ts";

test("one query finds orders, people, messages and products without accents", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db
    .prepare(
      "INSERT INTO user(id,name,email,phone) VALUES('u1','Žofia Ťažká','zofia@example.invalid','0900 123 456'),('u2','Peter O''Hara','peter@example.invalid',NULL)",
    )
    .run();
  const order = (id, reference, recipient, email, userId = null) =>
    db
      .prepare(
        `INSERT INTO "order"(id,reference,email,status,userId,total,snapshot,created,phone)
        VALUES(?,?,?,'new',?,2000,?,'2026-05-0'||?||'T00:00:00Z','+421 900 123 456')`,
      )
      .bind(
        id,
        reference,
        email,
        userId,
        JSON.stringify({
          locale: "en",
          lines: [{ name: { sk: "Fotoplátno", en: "Canvas" } }],
          checkout: { recipient },
        }),
        reference.at(-1),
      )
      .run();
  await order("a", "2605011", "Žofia Ťažká", "zofia@example.invalid", "u1");
  await order("b", "2605022", "Ján Čierny", "jan@example.invalid");
  await db.batch([
    db.prepare(
      "INSERT INTO orderReply(id,orderId,body,created) VALUES('r1','b','Kedy príde môj BALÍK?','2026-05-03T00:00:00Z'),('r2','b','Balík už prišiel.','2026-05-04T00:00:00Z'),('r3','a','Balík, kód ABCD-EFGH','2026-05-04T00:00:00Z')",
    ),
    db.prepare(
      `INSERT INTO product(id,name,status,materialRules) VALUES('p','{"sk":"Fotoplátno","en":"Canvas"}','draft','[]')`,
    ),
  ]);
  const search = (query, inbox = true) => staffSearch(db, query, "sk", inbox);
  const ids = async (query) =>
    (await search(query)).orders.map(({ id }) => id).join();

  assert.equal(await ids("zofia"), "a");
  assert.equal(await ids("ŤAŽKÁ žofia"), "a");
  assert.equal(await ids("cierny"), "b");
  assert.equal(await ids("5022"), "b");
  assert.equal(await ids("#2605011"), "a");
  assert.equal(await ids("jan@example.invalid"), "b");
  assert.equal(await ids("0900 123 456"), "b,a");
  assert.equal(await ids("x"), "");
  assert.equal(await ids("%"), "");
  assert.equal(await ids("one two three four five six seven"), "");

  const { people } = await search("zof");
  assert.deepEqual(people, [
    {
      id: "u1",
      name: "Žofia Ťažká",
      email: "zofia@example.invalid",
      orders: 1,
    },
  ]);
  assert.equal((await search("o'hara")).people[0].id, "u2");
  assert.equal((await search("900123456")).people[0].id, "u1");

  const { messages } = await search("balik", false);
  assert.equal(messages.length, 1, "one row per order, and no codes");
  assert.equal(messages[0].body, "Balík už prišiel.");
  const { products } = await search("fotoplatno");
  assert.deepEqual(products, [{ id: "p", name: "Fotoplátno", active: false }]);

  assert.equal((await recipientOf(db, "u1")).email, "zofia@example.invalid");
  assert.deepEqual(await recipientOf(db, "b"), {
    email: "jan@example.invalid",
    locale: "en",
  });
  assert.equal(await recipientOf(db, "nobody"), undefined);
});

test("a long message is cut around the words that were found", () => {
  const long =
    "Dobrý deň, ".repeat(20) + "stihne sa to do piatku? " + "x".repeat(200);
  const cut = excerpt(long, [foldText("piatku")]);
  assert.match(cut, /^….*piatku.*…$/);
  assert.ok(cut.length <= 122);
});
