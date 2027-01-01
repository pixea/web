import test from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import {
  allocateStudio,
  studioGrant,
  studioQuote,
  matchesGrant,
} from "../src/shop/studio-pricing.ts";
import { quoteItem } from "../src/utils/pricing.ts";
import {
  saveResponse,
  bestReward,
  publicationVersion,
} from "../src/shop/rewards.ts";
import { savePrice, customerPrices } from "../src/shop/customer-prices.ts";
import { commitOrder } from "../src/shop/submit.ts";

const grant = {
  item: "a",
  owner: "artist",
  gallery: "g",
  slug: "studio",
  host: "studio.example.invalid",
  share: "invite",
  revision: 0,
  photos: [["f", 1]],
};
const proof = studioGrant({
  id: grant.gallery,
  host: grant.host,
  share: grant.share,
  photographerId: grant.owner,
});
function item(id, key, metadata) {
  return {
    id,
    productId: "sample",
    files: {
      pieces: 1,
      items: [
        {
          id: key.split("/").at(-1),
          s3Key: key,
          name: "print.jpg",
          size: 1,
          hasThumbnail: false,
          metadata,
        },
      ],
    },
  };
}
const print = item("a", "gallery/g/f", { studioGrant: proof });
const ordinary = item("b", "test/upload");
const other = item("c", "gallery/other/f2", { studioGrant: "different" });

test("studio eligibility is bound to the entire line, including after edits", () => {
  assert.ok(matchesGrant(grant, print));
  for (const i of [
    ordinary,
    other,
    item("a", "gallery/g/f"),
    item("a", "gallery/other/f", { studioGrant: proof }),
    {
      ...print,
      files: { items: [...print.files.items, ...ordinary.files.items] },
    },
  ])
    assert.equal(matchesGrant(grant, i), false);
  assert.equal(matchesGrant({ ...grant, share: "replaced" }, print), false);
  assert.equal(matchesGrant({ ...grant, photos: [["f", 5]] }, print), false);
});

test("round per photographer and keep the margin private even with several studios", () => {
  const lines = ["a", "b", "c", "d", "e"].map((id) => ({
    item: { id },
    cents: 105,
  }));
  const prices = ["a", "b", "c", "d"].map((item, i) => ({
    item,
    owner: i < 2 ? "one" : item,
    mode: i === 3 ? "margin" : "client",
    percent: i === 2 ? 20 : 10,
  }));
  const { lines: net, reward, margins } = allocateStudio(lines, prices);
  assert.deepEqual(
    net.map((l) => l.cents),
    [94, 95, 84, 105, 105],
  );
  assert.equal(reward.cents, 42);
  assert.equal(reward.eligible, 315);
  assert.equal(reward.percent, undefined);
  assert.equal(margins[0].cents, 11);
  assert.deepEqual(net.slice(3), lines.slice(3));
});

test("a live invitation is rechecked in the D1 acceptance batch, preserving other discounts for later", async (t) => {
  const { db, close } = await startShop();
  t.after(close);
  const content = { id: "cart", saved: "1", items: [print, ordinary, other] };
  const sql = (q, ...values) =>
    db
      .prepare(q)
      .bind(...values)
      .run();
  await sql(
    `INSERT INTO user(id,email,emailVerified,roles,cart) VALUES
 ('artist','artist@example.invalid',1,json_array('customer','photographer'),NULL),
 ('staff','staff@example.invalid',1,json_array('customer','admin'),NULL),
 ('buyer','buyer@example.invalid',1,json_array('customer'),?)`,
    JSON.stringify(content),
  );
  await sql("INSERT INTO photographer(userId,slug) VALUES('artist','studio')");
  await sql(
    "INSERT INTO gallery(id,title,host,photographerId,share) VALUES('g','Test','studio.example.invalid','artist','invite')",
  );
  await sql(
    "INSERT INTO galleryPhoto(id,galleryId,name,size,ready) VALUES('f','g','print.jpg',1,1)",
  );
  const current = (patch = {}) => studioQuote(db, [{ ...grant, ...patch }]);
  assert.deepEqual((await current()).prices, []);
  await sql(
    "INSERT INTO studioRate(photographerId,percent,mode,revision,changedBy,changedAt) VALUES('artist',20,'client','r1','staff',1)",
  );
  for (const wrong of [
    { slug: null },
    { host: "other.example.invalid" },
    { owner: "buyer" },
    { gallery: "other" },
    { share: "invalid" },
    { revision: 1 },
    { photos: [] },
    { photos: [["f", 2]] },
    {
      photos: [
        ["f", 1],
        ["wrong", 1],
      ],
    },
  ])
    assert.deepEqual((await current(wrong)).prices, []);
  const first = await current();
  assert.equal(first.prices[0].percent, 20);
  await sql(
    `INSERT INTO "order"(id,email,status,userId,snapshot,total) VALUES('prior','buyer@example.invalid','delivered','buyer','{}',900)`,
  );
  await saveResponse(db, "prior", "buyer", "Too dark", {
    locale: "en",
    version: publicationVersion,
  });
  const award = await db.prepare(bestReward).bind("buyer").first();
  assert.equal(award.percent, 5);
  assert.equal(await savePrice(db, "staff", "buyer", "sample", null, 10), true);
  const prices = await customerPrices(db, "buyer", content.items);
  assert.equal(prices.length, 1);
  const product = await db
    .prepare("SELECT * FROM product WHERE id='sample'")
    .first();
  for (const k of ["name", "size", "configuration", "files", "pricing"])
    product[k] = JSON.parse(product[k]);
  const cart = { source: "user", userId: "buyer", content };
  const base = content.items.map((i) => quoteItem(product, i));
  const snapshot = (studio) => {
    const { lines, reward } = allocateStudio(base, studio.prices);
    return {
      lines,
      reward,
      checkout: {
        email: "buyer@example.invalid",
        phone: "1234567",
        delivery: "courier",
        address: {},
      },
      deliveryFee: 350,
      paymentFee: 120,
      total: lines.reduce((n, l) => n + l.cents, 470),
    };
  };
  const submit = (studio, s = snapshot(studio), a = null, p = []) =>
    commitOrder(
      db,
      cart,
      "buyer",
      "owner",
      "quote",
      s,
      [product],
      a,
      p,
      studio,
    );
  const initial = snapshot(first);
  assert.deepEqual(
    initial.lines.map((l) => l.cents),
    [160, 200, 200],
  );
  assert.equal(initial.total, 1030);
  assert.equal(await submit(first, initial, award), null);
  assert.equal(await submit(first, initial, null, prices), null);
  assert.equal(await submit(first, { ...initial, total: 1029 }), null);
  assert.equal(await submit(await current({ item: "b" })), null);
  for (const [table, change, undo] of [
    ["gallery", "share=NULL", "share='invite'"],
    ["gallery", "expiresAt=1", "expiresAt=NULL"],
    ["gallery", "delivery='selection'", "delivery=NULL"],
    ["gallery", "delivery='delivered'", "delivery=NULL"],
    ["galleryPhoto", "ready=0", "ready=1"],
    ["galleryPhoto", "size=9", "size=1"],
    [
      "user",
      "roles='[]' WHERE id='artist'",
      "roles=json_array('photographer') WHERE id='artist'",
    ],
    ["photographer", "slug='other'", "slug='studio'"],
  ]) {
    await sql("UPDATE " + table + " SET " + change);
    assert.deepEqual((await current()).prices, []);
    assert.equal(await submit(first), null, change);
    await sql("UPDATE " + table + " SET " + undo);
  }
  await sql("UPDATE studioRate SET percent=15,revision='r2'");
  assert.equal(await submit(first), null);
  const latest = await current();
  assert.equal(await submit(latest, initial), null);
  const accepted = await submit(latest);
  assert.ok(accepted);
  assert.equal(await submit(latest), null);
  assert.deepEqual(await db.prepare(bestReward).bind("buyer").first(), award);
  assert.deepEqual(await customerPrices(db, "buyer", content.items), prices);
  await sql("DELETE FROM studioRate WHERE photographerId='artist'");
  const row = await db
    .prepare('SELECT total,snapshot FROM "order" WHERE id=?')
    .bind(accepted)
    .first();
  assert.equal(row.total, 1040);
  assert.equal(JSON.parse(row.snapshot).reward.cents, 30);
  assert.equal(
    await db.prepare("SELECT count(*) n FROM studioMargin").first("n"),
    0,
  );
});
