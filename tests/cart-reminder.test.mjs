import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { migrations } from "../scripts/migrations.mjs";
import { readReturnToken } from "../retention/resume.mjs";
import { day } from "../retention/storage.mjs";

test("production cart notices have a private, scanner-safe opt-out at 24 hours and 7 days", async (t) => {
  const bundle = await build({
    entryPoints: ["retention/worker.mjs"],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    plugins: [
      {
        name: "shop",
        setup(b) {
          b.onLoad({ filter: /streaming\/worker\.js$/ }, () => ({
            contents: "export default {}",
          }));
        },
      },
    ],
  });
  const mail = [];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: bundle.outputFiles[0].text,
      compatibilityDate: "2026-07-01",
      compatibilityFlags: ["nodejs_compat"],
      cf: false,
      bindings: {
        AUTH_SECRET: "fixture",
        PIXEA_ENVIRONMENT: "production",
        PIXEA_NOTICES: "enabled",
        AUTH_RESEND_KEY: "local-only",
      },
      d1Databases: ["DB"],
      r2Buckets: ["PHOTOS"],
      outboundService: async (request) => {
        assert.equal(request.url, "https://api.resend.com/emails");
        assert.equal(request.headers.get("authorization"), "Bearer local-only");
        mail.push(await request.json());
        return Response.json({ id: "test" });
      },
    }),
  );
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const file of migrations())
    for (const sql of file.sql.split("--> statement-breakpoint"))
      if (sql.trim()) await db.prepare(sql).run();

  const saved = Date.now() - 8 * day;
  const bucket = await mf.getR2Bucket("PHOTOS");
  const s3Key = "a".repeat(64) + "/" + crypto.randomUUID();
  await bucket.put("original/" + s3Key, "test");
  await db
    .prepare(
      "INSERT INTO product(id,name,slug,status,files,configuration) VALUES('album',?,'{}','active',?,?)",
    )
    .bind(
      JSON.stringify({ sk: "Fotoalbum", en: "Album" }),
      JSON.stringify({ piecePerFile: false }),
      JSON.stringify([
        {
          id: "cover",
          type: "radio-card",
          options: [
            { id: "blue", name: { sk: "Modrá & biela", en: "Blue & white" } },
          ],
        },
        { id: "note", type: "textarea" },
      ]),
    )
    .run();
  const cart = JSON.stringify({
    id: "private-cart",
    locale: "sk",
    saved: new Date(saved).toISOString(),
    items: [
      {
        productId: "album",
        comment: "private-free-text",
        configuration: [
          { id: "note", value: "private-cover-text" },
          { id: "cover", value: "blue" },
        ],
        size: { dimensions: [150, 210] },
        files: {
          pieces: 3,
          items: [{ s3Key, name: "family.jpg", pieces: 15, size: 4 }],
        },
      },
    ],
  });
  // "auto" was switched on for everyone. Nobody agreed to it, so it sends nothing.
  for (const locale of ["auto", "sk", "en"]) {
    await db
      .prepare(
        "INSERT INTO user(id,email,emailVerified,reminderLocale,cart) VALUES(?,?,1,?,?)",
      )
      .bind("private-" + locale, locale + "@example.invalid", locale, cart)
      .run();
  }
  const worker = await mf.getWorker();
  const advance = async (age, expected) => {
    await worker.scheduled({ scheduledTime: saved + age, cron: "17 3 * * *" });
    assert.equal(mail.length, expected);
  };
  await advance(day - 1, 0);
  await advance(day, 2);
  const preference = () =>
    db
      .prepare("SELECT reminderLocale FROM user WHERE id='private-sk'")
      .first("reminderLocale");
  for (const { html, text, headers, to } of mail) {
    const sk = to === "sk@example.invalid";
    const title = sk ? "Pokračovať v objednávke" : "Continue my order";
    const url =
      "https://pixea.sk/" +
      (sk ? "sk/objednavka/pokracovat#" : "en/order/resume#");
    for (const body of [html, text]) {
      assert.ok(body.includes(title) && body.includes(url));
      assert.ok(body.includes("info@pixea.sk"));
      assert.ok(body.includes(sk ? "Fotoalbum" : "Album"));
      assert.ok(body.includes(sk ? "3 ks" : "× 3"));
      assert.ok(body.includes("15 × 21 cm"));
      assert.doesNotMatch(
        body,
        /private-|family\.jpg|example\.invalid|<img[^>]* src="http|dev\.pixea\.sk/,
      );
      assert.ok(!body.includes(s3Key));
      assert.equal(body.match(/\/api\/unsubscribe-bag/g)?.length, 1);
    }
    assert.ok(html.includes(sk ? "Modrá &amp; biela" : "Blue &amp; white"));
    assert.ok(text.includes(sk ? "Modrá & biela" : "Blue & white"));
    assert.equal(
      headers["List-Unsubscribe-Post"],
      "List-Unsubscribe=One-Click",
    );
    assert.match(
      headers["List-Unsubscribe"],
      /^<https:\/\/pixea\.sk\/api\/unsubscribe-bag\?/,
    );
    const stop = text
      .split("\n")
      .find((line) => line.includes("/api/unsubscribe-bag"));
    assert.ok(html.includes(stop.replaceAll("&", "&amp;")));
    const get = await mf.dispatchFetch(stop);
    assert.equal(get.status, 200);
    assert.match(get.headers.get("Cache-Control"), /no-store/);
    assert.equal(get.headers.get("Referrer-Policy"), "no-referrer");
    const page = await get.text();
    assert.match(page, /<form method="post">/);
    assert.doesNotMatch(page, /private-|example\.invalid/);
    const post = { method: "POST", body: "action=stop" };
    assert.equal((await mf.dispatchFetch(stop + "bad", post)).status, 400);
    assert.equal(
      (await mf.dispatchFetch(stop, { method: "POST" })).status,
      400,
    );
    if (sk) assert.equal(await preference(), "sk");
    if (sk) {
      for (let i = 0; i < 2; i++) {
        const response = await mf.dispatchFetch(stop, post);
        assert.equal(response.status, 200);
        assert.match(await response.text(), /Pripomienky a ponuky sú vypnuté/);
        assert.equal(await preference(), null);
      }
    }
  }
  await advance(7 * day - 1, 2);
  await advance(7 * day, 3);
  assert.equal(mail[2].to, "en@example.invalid");
  await advance(8 * day, 3);
  const links = mail.map(
    (message) =>
      message.text
        .split("\n")
        .find((line) => line.includes("#"))
        .split("#")[1],
  );
  assert.equal(new Set(links).size, 3);
  for (const [i, link] of links.entries()) {
    if (i === 2) {
      const claims = await readReturnToken("fixture", link);
      assert.equal(claims.exp - claims.iat, 48 * 3600);
      assert.equal(claims.cart, "private-cart");
      assert.equal(claims.email, "en@example.invalid");
    } else {
      await assert.rejects(readReturnToken("fixture", link), {
        code: "ERR_JWT_EXPIRED",
      });
    }
  }
  const old = mail[2].text
    .split("\n")
    .find((line) => line.includes("/api/unsubscribe-bag"));
  await db
    .prepare(
      "UPDATE user SET email='new@example.invalid' WHERE id='private-en'",
    )
    .run();
  assert.equal(
    (await mf.dispatchFetch(old, { method: "POST", body: "action=stop" }))
      .status,
    400,
  );
  assert.equal(
    await db
      .prepare("SELECT reminderLocale FROM user WHERE id='private-en'")
      .first("reminderLocale"),
    "en",
  );
  assert.ok(await bucket.head("original/" + s3Key));
});
