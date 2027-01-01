import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  dispatchQueue,
  findByCode,
  findParcels,
  packParcel,
  readyToSend,
  trackingNumber,
  unpackParcel,
} from "../src/shop/dispatch-queue.ts";
import { packetLabels } from "../src/shop/packeta.ts";

const at = (hour) => Date.parse(`2026-01-05T${hour}:00:00Z`);

async function fixture(t) {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  const add = (id, status = "prepared") =>
    db
      .prepare(
        `INSERT INTO "order"(id,email,total,reference,status,paid,created,updated,snapshot)
        VALUES(?,'buyer@example.invalid',1,?,?,1,'2026-01-04T08:00:00Z','2026-01-04T09:00:00Z',?)`,
      )
      .bind(
        id,
        "REF" + id.toUpperCase(),
        status,
        JSON.stringify({
          lines: [
            {
              item: {
                id: "a",
                size: { dimensions: [100, 150] },
                files: { items: [] },
              },
              quantity: 1,
            },
          ],
          checkout: { payment: "transfer", delivery: "zbox" },
        }),
      )
      .run();
  const names = async () => {
    const { toPack, packed, away } = await dispatchQueue(db);
    return [toPack, packed, away].map((list) =>
      list.map(({ order }) => order.id).join(),
    );
  };
  return { db, add, names };
}

test("an order goes from packing to pickup and can be unpacked", async (t) => {
  const { db, add, names } = await fixture(t);
  await add("one");
  await add("two");
  await add("new", "processed");
  await add("gone", "delivery");
  assert.deepEqual(await names(), ["one,two", "", "gone"]);
  assert.equal(await readyToSend(db), 2);
  assert.equal(await packParcel(db, "new", ""), false);
  assert.equal(await packParcel(db, "gone", ""), false);
  assert.equal(await packParcel(db, "one", "<script>"), false);
  assert.ok(await packParcel(db, "one", " 0123 4567 ", at("09")));
  assert.deepEqual(await names(), ["two", "one", "gone"]);
  assert.equal(await trackingNumber(db, "one"), "0123 4567");
  assert.equal(await trackingNumber(db, "two"), null);
  assert.ok(await unpackParcel(db, "one"));
  assert.equal(await unpackParcel(db, "one"), false);
  assert.deepEqual(await names(), ["one,two", "", "gone"]);
});

test("a reprint, a correction or another round of production asks for packing again", async (t) => {
  const { db, add, names } = await fixture(t);
  for (const id of ["one", "two", "three"]) {
    await add(id);
    assert.ok(await packParcel(db, id, "", at("09")));
  }
  await db
    .prepare(
      `INSERT INTO misprint(id,orderId,itemId,copies,reason,created) VALUES('m','one','a',1,'Scratch','2026-01-05T10:00:00Z')`,
    )
    .run();
  const [one] = await findParcels(db, ["one"]);
  assert.equal(one.blocked, "reprint");
  assert.equal(one.packed, null);
  assert.equal(await packParcel(db, "one", ""), false);
  await db
    .prepare("UPDATE misprint SET finished='2026-01-05T11:00:00.000Z'")
    .run();
  assert.deepEqual(await names(), ["one", "three,two", ""]);
  await db
    .prepare(
      `INSERT INTO orderCorrection(id,orderId,version,flags) VALUES('c','two',1,'[]')`,
    )
    .run();
  assert.equal((await findParcels(db, ["two"]))[0].blocked, "correction");
  assert.equal(await packParcel(db, "two", ""), false);
  await db
    .prepare(
      `INSERT INTO outbox(id,orderId,revision,status,note,created,staff) VALUES('s','three',2,'prepared','','2026-01-05T12:00:00.000Z',0)`,
    )
    .run();
  assert.deepEqual(await names(), ["one,three,two", "", ""]);
  assert.ok(await packParcel(db, "three", "", at("13")));
  assert.deepEqual(await names(), ["one,two", "three", ""]);
});

test("a scanned code finds the order by reference, Packeta or typed number", async (t) => {
  const { db, add } = await fixture(t);
  await add("one");
  await add("two");
  await db
    .prepare("INSERT INTO packetaDraft VALUES('one','created','Z123',1)")
    .run();
  await packParcel(db, "two", "ab 77");
  assert.equal(await trackingNumber(db, "one"), "Z123");
  for (const [code, id] of [
    ["#refone", "one"],
    [" z123 ", "one"],
    ["AB 77", "two"],
    ["nothing", null],
    ["", null],
  ])
    assert.equal(await findByCode(db, code), id, code);
});

test("Packeta labels are requested by packet id and only a PDF is accepted", async (t) => {
  const requests = [];
  let answer = "";
  t.mock.method(globalThis, "fetch", async (url, { body }) => {
    requests.push(body);
    return new Response(answer);
  });
  const reply = (data) =>
    `<response><status>ok</status><result>${btoa(data)}</result></response>`;
  answer = reply("%PDF-1.4 label");
  const pdf = await packetLabels(["Z12", "Z34"], "secret&");
  assert.equal(new TextDecoder().decode(pdf), "%PDF-1.4 label");
  assert.match(requests[0], /<apiPassword>secret&amp;<\/apiPassword>/);
  assert.match(
    requests[0],
    /<packetIds><id>12<\/id><id>34<\/id><\/packetIds><format>A6 on A4<\/format>/,
  );
  for (const bad of [
    reply("<html>"),
    "<response><status>fault</status><fault>PacketIdFault</fault></response>",
  ]) {
    answer = bad;
    await assert.rejects(packetLabels(["Z12"], "x"), /unavailable/);
  }
  await assert.rejects(packetLabels(["12"], "x"), /Invalid/);
  await assert.rejects(packetLabels([], "x"), /Invalid/);
  assert.equal(requests.length, 3);
});
