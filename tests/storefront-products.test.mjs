import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { migrations } from "../scripts/migrations.mjs";
import { storefrontName } from "../src/shop/print-products.ts";

test("the former Slovak product name changes only for the storefront", () => {
  const name = { sk: "Fotografia na doske", en: "Board" };
  assert.deepEqual(storefrontName(name), { sk: "Fotopanel", en: "Board" });
  assert.equal(name.sk, "Fotografia na doske");
  const other = { sk: "Fotografia", en: "Photo" };
  assert.equal(storefrontName(other), other);
});

test("the product update keeps stable URLs and only drafts magnets once", () => {
  const sql = readFileSync("scripts/storefront-products.sql", "utf8");
  const db = new DatabaseSync(":memory:");
  for (const { sql } of migrations()) db.exec(sql);
  db.exec(sql);
  assert.equal(db.prepare("SELECT count(*) n FROM product").get().n, 0);
  db.exec(`INSERT INTO product (id,name,slug,status,image,files,size,configuration,pricing)
    VALUES ('print','{"sk":"Fotografie"}','{}','active','photo.jpg','{"piecePerFile":true}',
            '{"options":[{"dimensions":[100,150]}]}','[{"id":"finish"}]','{"formula":"2"}'),
           ('board','{"sk":"Fotografia na doske","en":"Board"}','{"sk":"doska"}',
            'active','panel.jpg','{}','{}','[]','{}')`);
  db.exec(sql);
  db.exec(sql);
  const board = db.prepare("SELECT * FROM product WHERE id='board'").get();
  assert.deepEqual(JSON.parse(board.name), { sk: "Fotopanel", en: "Board" });
  assert.equal(JSON.parse(board.slug).sk, "doska");
  const [magnet] = db
    .prepare("SELECT * FROM product WHERE status='draft'")
    .all();
  const photo = db.prepare("SELECT * FROM product WHERE id='print'").get();
  for (const key of [
    "files",
    "size",
    "configuration",
    "materialRules",
    "pricing",
  ])
    assert.equal(magnet[key], photo[key]);
  assert.equal(db.prepare("SELECT count(*) n FROM product").get().n, 3);
  db.close();
});
