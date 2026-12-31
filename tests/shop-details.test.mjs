import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { migrations } from "../scripts/migrations.mjs";
import {
  contactLinks,
  defaults,
  fill,
  history,
  loadShop,
  saveShop,
  shopDetails,
} from "../src/lib/shop-details.ts";

function database(t, ready = true) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  if (ready) for (const file of migrations()) sql.exec(file.sql);
  const prepare = (query) => {
    const stmt = sql.prepare(query);
    const bound = (...args) => ({
      first: async () => stmt.get(...args),
      all: async () => ({ results: stmt.all(...args) }),
      run: async () => ({
        meta: { changes: Number(stmt.run(...args).changes) },
      }),
    });
    return { ...bound(), bind: bound };
  };
  return { sql, db: { prepare } };
}

const edit = (patch, seller = {}) => ({
  ...defaults,
  ...patch,
  seller: { ...defaults.seller, ...seller },
});

test("details are tidied up, and mistakes are refused", () => {
  const parsed = shopDetails.parse({
    ...defaults,
    phone: "0903/123 456",
    shop: { street: " Hlavná 1 ", zip: "08001", city: "Prešov" },
  });
  assert.equal(parsed.phone, "+421 903 123 456");
  assert.deepEqual(parsed.shop, {
    street: "Hlavná 1",
    zip: "080 01",
    city: "Prešov",
  });
  for (const wrong of [
    edit({ email: "info@pixea" }),
    edit({ phone: "123" }),
    edit({ registerUrl: "javascript:alert(1)" }),
    edit({}, { companyId: "36487709" }),
    edit({}, { vatId: "2020015547" }),
    edit({}, { name: "" }),
    // These would change the meaning of the legal texts or an email.
    edit({}, { name: "[Firma](https://example.com)" }),
    edit({}, { register: "<b>x</b>" }),
  ])
    assert.equal(shopDetails.safeParse(wrong).success, false);
});

test("a saved change is used everywhere and older versions stay", async (t) => {
  const { db, sql } = database(t);
  sql.exec("INSERT INTO user(id,name) VALUES('a','Eva')");
  assert.deepEqual(await loadShop(db), defaults);
  const first = edit({ email: "ahoj@example.com" });
  assert.equal(await saveShop(db, first, 0, "a", 5), true);
  // Someone who opened the page earlier can't undo it by accident.
  assert.equal(await saveShop(db, defaults, 0, "a"), false);
  assert.equal(
    await saveShop(db, edit({ phone: "+421 911 111 111" }), 1, "a"),
    true,
  );
  assert.equal((await loadShop(db)).phone, "+421 911 111 111");
  const versions = await history(db);
  assert.deepEqual(
    versions.map((v) => [v.id, v.details.email, v.changedBy]),
    [
      [2, "info@pixea.sk", "Eva"],
      [1, "ahoj@example.com", "Eva"],
    ],
  );
});

test("the company stays the same once it has issued an invoice", async (t) => {
  const { db, sql } = database(t);
  sql.exec("INSERT INTO user(id) VALUES('a')");
  const other = edit({}, { companyId: "00000019" });
  const moved = edit({}, { street: "Nová 5" });
  assert.equal(shopDetails.safeParse(other).success, true);
  sql.exec(`PRAGMA foreign_keys=OFF; PRAGMA ignore_check_constraints=ON;
    INSERT INTO invoice(id,orderId,kind,sellerId,series,sequence,number,event,issuedAt,issuedBy,issueDate,supplyDate,netCents,vatCents,grossCents,appliedCents,balanceCents,snapshot)
    VALUES('i','o','supply','36487708','PX-F-2027',1,'PX-F-2027-000001','supply:o','2027-01-01','a','2027-01-01','2027-01-01',0,0,0,0,0,'{}');
    PRAGMA foreign_keys=ON`);
  assert.equal(await saveShop(db, other, 0, "a"), false);
  assert.equal(await saveShop(db, moved, 0, "a"), true);
});

test("without the table the original details are used, other errors surface", async (t) => {
  const { db } = database(t, false);
  assert.equal(await history(db), undefined);
  assert.deepEqual(await loadShop(db), defaults);
  const broken = {
    prepare: () => ({
      bind: () => ({
        all: async () => {
          throw Error("D1 is busy");
        },
      }),
    }),
  };
  await assert.rejects(loadShop(broken), /busy/);
});

test("legal texts take the details in both languages", () => {
  const shop = edit(
    { email: "ahoj@example.com", phone: "+421 911 111 111" },
    { name: "Nová, s.r.o.", street: "Nová 5" },
  );
  for (const locale of ["sk", "en"]) {
    const pages = JSON.parse(readFileSync(`content/${locale}.json`, "utf8"));
    for (const { markdown } of Object.values(pages)) {
      const text = fill(markdown, shop, locale);
      assert.doesNotMatch(text, /\{\{|D\.MEDIA|info@pixea\.sk|Nemcovce 27/);
    }
    const terms = fill(pages.terms.markdown, shop, locale);
    assert.match(terms, /Nová, s\.r\.o\.[^]*Nová 5, 082 12/);
    assert.match(
      terms,
      /\(mailto:ahoj@example\.com\)[^]*\(tel:\+421911111111\)/,
    );
  }
  assert.throws(() => fill("{{nothing}}", shop, "sk"), /Unknown detail/);
  assert.deepEqual(
    contactLinks(shop, "sk", "1234567890").map(({ label }) => label),
    ["ahoj@example.com", "0911 111 111"],
  );
});

test("nobody writes the details into the code", () => {
  const { seller, shop, phone } = defaults;
  const known = [
    seller.name,
    seller.companyId,
    seller.taxId,
    seller.street,
    shop.street,
    phone,
    "+421917689801",
    "0917 689 801",
  ];
  // The Peppol address belongs to the Verteco login, not to the page.
  const skip = ["src/shop/verteco/ubl.ts"];
  for (const file of globSync(
    "{src,retention,messages,content}/**/*.{ts,tsx,mjs,json}",
  )) {
    if (file === "content/shop.json" || skip.includes(file)) continue;
    const source = readFileSync(file, "utf8");
    for (const value of known)
      assert.ok(!source.includes(value), `${file} contains ${value}`);
  }
});
