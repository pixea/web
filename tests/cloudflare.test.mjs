import { get as httpGet } from "node:http";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { Miniflare, convertV4MiniflareOptions, Response } from "miniflare";
import { previewConfig, previewName } from "../scripts/preview.mjs";

const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));

test("preview names are stable, collision-resistant and exclude production", () => {
  for (const branch of ["", "main", "master", "production", "HEAD"]) {
    assert.throws(() => previewName(branch));
  }
  assert.equal(previewName("feature/cart"), previewName("feature/cart"));
  assert.notEqual(previewName("feature-cart"), previewName("feature/cart"));
  assert.match(previewName("foo/".repeat(90)), /^[a-z0-9-]{1,36}$/);
});

test("preview-only settings require an explicit D1 ID", () => {
  assert.throws(() => previewConfig(config));
  const id = "01234567-89ab-cdef-0123-456789abcdef";
  assert.throws(() => previewConfig({ ...config, name: "production" }, id));
  const { previews } = previewConfig(config, id);
  assert.equal(previews.d1_databases[0].database_id, id);
  assert.equal(previews.r2_buckets[0].bucket_name, "pixea-photos-preview");
  assert.equal(previews.images.binding, "IMAGES");
  assert.equal(previews.vars.AUTH_SECRET, undefined);
});

test("built Worker with disposable D1, R2 and a local email sink", async (t) => {
  let message;
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: ".open-next/test-bundle/worker.js",
      cf: false,
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      d1Databases: ["DB"],
      r2Buckets: ["PHOTOS"],
      images: { binding: "IMAGES" },
      bindings: {
        AUTH_TRUST_HOST: "true",
        AUTH_SECRET: randomBytes(32).toString("hex"),
        AUTH_RESEND_KEY: "local-test",
        PIXEA_TEST_MAIL: "0",
        AUTH_URL: "http://localhost",
        PIXEA_STAFF_EMAIL: "staff@example.invalid",
        PIXEA_DELIVERY: JSON.stringify({ pickup: { shipping: 100, cod: 50 } }),
      },
      outboundService: async (request) => {
        if (request.url === "https://api.resend.com/emails") {
          message = await request.json();
          return new Response(JSON.stringify({ id: "local-email" }), {
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(null, { status: 502 });
      },
    }),
  );
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("drizzle/d1")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync("drizzle/d1/" + file, "utf8");
    for (const statement of sql.split("--> statement-breakpoint")) {
      if (statement.trim()) await db.prepare(statement).run();
    }
  }

  // Use the local HTTP listener so Host matches the public URL on internal rewrites.
  const base = "http://localhost:" + (await mf.ready).port;
  function client() {
    const jar = new Map();
    return async (path, method = "GET", data, action) => {
      const headers = {
        origin: base,
        cookie: [...jar].map((pair) => pair.join("=")).join("; "),
      };
      let body;
      if (data instanceof URLSearchParams) {
        headers["content-type"] = "application/x-www-form-urlencoded";
        body = data.toString();
      } else if (Buffer.isBuffer(data)) {
        headers["content-type"] = "image/jpeg";
        body = data;
      } else if (data !== undefined) {
        headers["content-type"] = "application/json";
        body = JSON.stringify(data);
      }
      if (action) {
        headers["next-action"] = action;
        headers["content-type"] = "text/plain;charset=UTF-8";
        headers.accept = "text/x-component";
      }
      const res = await fetch(base + path, {
        method,
        headers,
        body,
        redirect: "manual",
      });
      for (const cookie of res.headers.getSetCookie()) {
        const [name, ...values] = cookie.split(";")[0].split("=");
        jar.set(name, values.join("="));
      }
      return res;
    };
  }
  const guest = client();
  const other = client();
  const user = client();
  const photo = readFileSync("public/family.jpg");
  const metadata = { contentType: "image/jpeg", fileSize: photo.length };

  const manifest = JSON.parse(
    readFileSync(".next/server/server-reference-manifest.json", "utf8"),
  );
  const actionId = (name) => {
    const match = Object.entries(manifest.node).find(
      ([, entry]) => entry.exportedName === name,
    );
    assert.ok(match, "Missing server action " + name);
    return match[0];
  };
  const save = async (name, value) => {
    const response = await guest(
      "/en/order/item/test?productId=sample",
      "POST",
      ["test", "sample", value],
      actionId(name),
    );
    assert.equal(response.status, 200);
    await response.text();
  };

  await t.test(
    "two carts stay independent across localized routes",
    async () => {
      assert.equal((await guest("/en/order")).status, 200);
      assert.equal((await other("/sk/objednavka")).status, 200);
      assert.equal((await guest("/sk/objednavka")).status, 200);
      const count = await db
        .prepare('select count(*) as n from "guest-cart"')
        .first("n");
      assert.equal(count, 2);
      assert.equal((await guest("/en/users")).status, 307);
    },
  );

  await t.test(
    "concurrent cart changes persist together and retain main's pricing",
    async () => {
      await db
        .prepare(
          `INSERT INTO product (id, name, slug, size, status, files, pricing, image)
      VALUES ('sample','{"en":"Test print","sk":"Foto"}','{"en":"sample","sk":"fotka"}',
        '{"options":[{"dimensions":[100,150]}]}','active','{"piecePerFile":true}',
        '{"formula":"files.pieces * 2"}','photo.jpg')`,
        )
        .run();
      const page = await guest("/en/product/sample");
      assert.equal(page.status, 200);
      assert.match(await page.text(), /Test print/);
      await Promise.all([
        save("savePiecesAction", 3),
        save("saveCartItemSizeAction", { dimensions: [100, 150] }),
        save("saveCartItemConfigurationAction", { id: "note", value: "test" }),
      ]);
      const result = await db
        .prepare(
          `SELECT content FROM "guest-cart" WHERE json_array_length(content, '$.items') = 1`,
        )
        .first("content");
      assert.ok(result);
      const [item] = JSON.parse(result).items;
      assert.equal(item.files.pieces, 3);
      assert.equal(item.price, 6);
      assert.deepEqual(item.size.dimensions, [100, 150]);
      assert.deepEqual(item.configuration, [{ id: "note", value: "test" }]);
    },
  );

  await t.test(
    "the Slovak product URL resolves its localized D1 slug",
    async () => {
      await db
        .prepare(
          `INSERT INTO product (id, name, slug, size, status, files, image)
      VALUES ('print','{"en":"Photo print","sk":"Skúšobná tlač"}',
        '{"en":"photo-print","sk":"tlac-fotografii"}',
        '{"options":[{"dimensions":[100,150]}]}','active','{"piecePerFile":true}','photo.jpg')`,
        )
        .run();
      const res = await guest("/sk/produkt/tlac-fotografii");
      assert.equal(res.status, 200);
      assert.match(await res.text(), /Skúšobná tlač/);
    },
  );

  await t.test(
    "R2 bytes are private, immutable and bounded for guests",
    async () => {
      const request = await guest("/api/s3/single-part", "POST", metadata);
      assert.equal(request.status, 200);
      const { url } = await request.json();
      const put = await guest(url, "PUT", photo);
      assert.equal(put.status, 200);
      const location = put.headers.get("location");
      assert.ok(location);
      assert.deepEqual(
        Buffer.from(await (await guest(location)).arrayBuffer()),
        photo,
      );
      assert.equal((await other(location)).status, 404);
      assert.equal((await other(url, "PUT", photo)).status, 404);
      assert.equal((await guest(url, "PUT", photo)).status, 409);
      assert.equal(
        (await guest("/api/s3/multipart", "POST", metadata)).status,
        401,
      );
      assert.equal(
        (
          await guest("/api/s3/single-part", "POST", {
            ...metadata,
            fileSize: 32 * 1024 * 1024 + 1,
          })
        ).status,
        400,
      );
    },
  );

  await t.test(
    "the Images binding produces a private 256 px JPEG in R2",
    async () => {
      const { url } = await (
        await guest("/api/s3/single-part", "POST", metadata)
      ).json();
      const uploaded = await guest(url, "PUT", photo);
      assert.equal(uploaded.status, 200);
      const s3Key = new URL(url, base).searchParams.get("key");
      await save("addFileToCartItemAction", {
        id: "local-photo",
        name: "test.jpg",
        size: photo.length,
        s3Key,
        hasThumbnail: false,
      });
      const path = "/api/s3/thumbnail/" + s3Key;
      const thumbnail = await guest(path);
      assert.equal(thumbnail.status, 200);
      assert.equal(thumbnail.headers.get("content-type"), "image/jpeg");
      assert.equal(thumbnail.headers.get("cache-control"), "private, no-store");
      const { IMAGES } = await mf.getBindings();
      const info = await IMAGES.info(thumbnail.body);
      assert.equal(info.width, 256);
      assert.equal(info.height, 256);
      assert.equal((await other(path)).status, 404);
    },
  );

  await t.test(
    "email code sign-in uses the D1 Auth.js adapter without sending mail",
    async () => {
      const { csrfToken } = await (await user("/api/auth/csrf")).json();
      const email = "customer@example.invalid";
      const callbackUrl = "/en/order";
      const start = await user(
        "/api/auth/signin/resend",
        "POST",
        new URLSearchParams({ email, csrfToken, callbackUrl }),
      );
      assert.equal(start.status, 302);
      const code = message?.text?.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)?.[0];
      assert.ok(code && message.html);
      const params = new URLSearchParams({
        email,
        token: code.replace("-", ""),
        callbackUrl,
      });
      assert.equal(
        (await user("/api/auth/callback/resend?" + params)).status,
        302,
      );
      const session = await (await user("/api/auth/session")).json();
      assert.equal(session.user.email, email);
      assert.equal(session.user.role, "customer");
      assert.equal((await user("/en/order")).status, 200);
    },
  );

  await t.test(
    "an authenticated multipart upload is reassembled in order",
    async () => {
      const a = Buffer.alloc(8 * 1024 * 1024, 17);
      const b = Buffer.from("last bytes");
      const start = await user("/api/s3/multipart", "POST", {
        ...metadata,
        fileSize: a.length + b.length,
      });
      assert.equal(start.status, 200);
      const { key, uploadId } = await start.json();
      const parts = [];
      for (const [i, bytes] of [a, b].entries()) {
        const params = new URLSearchParams({
          key,
          uploadId,
          partNumber: String(i + 1),
        });
        const res = await user("/api/s3/multipart?" + params, "PUT", bytes);
        assert.equal(res.status, 200);
        parts.push({ ETag: res.headers.get("etag"), PartNumber: i + 1 });
      }
      const finish = await user("/api/s3/multipart-completion", "POST", {
        key,
        uploadId,
        parts: parts.reverse(),
      });
      assert.equal(finish.status, 200);
      const { location } = await finish.json();
      assert.deepEqual(
        Buffer.from(await (await user(location)).arrayBuffer()),
        Buffer.concat([a, b]),
      );
      assert.equal((await guest(location)).status, 404);
    },
  );

  await t.test(
    "checkout rejects stale prices and concurrent submissions only consume a guest cart once",
    async () => {
      const content = await db
        .prepare(
          `SELECT content FROM "guest-cart" WHERE json_array_length(content,'$.items')=1`,
        )
        .first("content");
      assert.ok(content);
      const [item] = JSON.parse(content).items;
      const photo = item.files.items[0];
      const rawPath = "/api/s3/download?key=" + encodeURIComponent(photo.s3Key);
      const url = "/api/photos/" + photo.id;
      assert.equal((await guest(rawPath)).status, 200);
      assert.equal((await other(url + "?line=test")).status, 404);
      const checkout = {
        name: "Test Buyer",
        phone: "+421900000000",
        email: "test@example.invalid",
        payment: "cod",
        delivery: "pickup",
        destination: "Test point",
      };
      async function place(revision, total) {
        const response = await guest(
          "/en/order?step=checkout",
          "POST",
          [checkout, [{ id: item.id, revision, quote: { price: 600 } }], total],
          actionId("submit"),
        );
        assert.equal(response.status, 200);
        await response.text();
      }
      const count = () =>
        db.prepare('SELECT count(*) AS n FROM "order"').first("n");
      await place(item.revision, 1);
      await place(item.revision - 1, 750);
      assert.equal(await count(), 0);
      await Promise.all([place(item.revision, 750), place(item.revision, 750)]);
      assert.equal(await count(), 1);
      const order = await db.prepare('SELECT * FROM "order"').first();
      assert.equal(order.total, 750);
      assert.equal(order.status, "new");
      assert.equal(order.paid, 0);
      assert.equal(
        await db.prepare("SELECT count(*) AS n FROM outbox").first("n"),
        2,
      );
      assert.equal((await guest(rawPath)).status, 404);
      assert.equal((await guest(url + "?line=test")).status, 404);
      assert.equal((await guest(url + "?order=" + order.id)).status, 200);
      assert.equal((await other(url + "?order=" + order.id)).status, 404);
      assert.equal(
        (await user(url + "?order=" + order.id + "&staff")).status,
        404,
      );
      assert.equal((await guest("/api/download/" + order.id)).status, 404);
    },
  );

  await t.test(
    "gallery access requires the correct studio, a shared link and an active partner",
    async () => {
      const key = randomBytes(32).toString("base64url");
      const picture = {
        id: "picture",
        s3Key: "studio/photo",
        name: "client.jpg",
        size: photo.length,
        hasThumbnail: false,
        pieces: 1,
      };
      const bucket = await mf.getR2Bucket("PHOTOS");
      await bucket.put("original/studio/photo", photo, {
        httpMetadata: { contentType: "image/jpeg" },
      });
      await db
        .prepare(
          "INSERT INTO user(id,photographer) VALUES ('partner',1),('another',1)",
        )
        .run();
      await db
        .prepare(
          "INSERT INTO studio(id,owner,slug,name,accent) VALUES ('one','partner','bodka','Bodka','#315f55'),('two','another','river','River','#163f75')",
        )
        .run();
      await db
        .prepare(
          "INSERT INTO gallery(id,author,title,studioId,token,photos,shared) VALUES ('invitation','partner','Sample','one',?,?,1)",
        )
        .bind(key, JSON.stringify([picture]))
        .run();
      const url = "/api/photos/picture?gallery=" + key + "&full";
      const archive = "/api/gallery/" + key + "/download?v=0&photos=0";
      async function read(host, path = url) {
        // Miniflare's dispatchFetch rewrites Host to localhost. Exercise real incoming Host headers.
        return new Promise((resolve, reject) => {
          httpGet(base + path, { headers: { Host: host } }, (response) => {
            response.resume();
            response.on("end", () => resolve(response.statusCode));
          }).on("error", reject);
        });
      }
      assert.equal(await read("bodka.pixea.sk"), 200);
      assert.equal(await read("bodka.pixea.sk", archive), 200);
      assert.equal(
        await read("bodka.pixea.sk", archive.replace("v=0", "v=1")),
        409,
      );
      for (const host of [
        "river.pixea.sk",
        "pixea.sk",
        "example.workers.dev",
        "unregistered.pixea.sk",
      ]) {
        assert.equal(await read(host), 404, host);
        assert.equal(await read(host, archive), 404, host);
      }
      assert.equal(
        await read("bodka.pixea.sk", "/en/gallery/manage/invitation"),
        404,
      );
      await db
        .prepare("UPDATE user SET photographer=0 WHERE id='partner'")
        .run();
      assert.equal(await read("bodka.pixea.sk"), 404);
      await db
        .prepare("UPDATE user SET photographer=1 WHERE id='partner'")
        .run();
      await db
        .prepare("UPDATE gallery SET shared=0 WHERE id='invitation'")
        .run();
      assert.equal(await read("bodka.pixea.sk"), 404);
      assert.equal(await read("bodka.pixea.sk", archive), 404);
    },
  );
});

test("precompiled price grammar matches the source", async () => {
  const { priceRecipe } = await import("../scripts/compile-pricing.mjs");
  assert.equal(
    readFileSync("src/utils/price.ohm.json", "utf8"),
    priceRecipe(),
    "Run node scripts/compile-pricing.mjs after changing the price grammar",
  );
});
