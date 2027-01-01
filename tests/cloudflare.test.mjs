import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { Miniflare, convertV4MiniflareOptions, Response } from "miniflare";
import { cameraJpeg, checkRecord } from "./photo-metadata.mjs";
import { startShop } from "../browser/local.mjs";
import { previewName } from "../scripts/preview.mjs";

const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));

test("preview names are stable, collision-resistant and exclude production", () => {
  for (const branch of ["", "main", "master", "production", "HEAD"]) {
    assert.throws(() => previewName(branch));
  }
  assert.equal(previewName("feature/cart"), previewName("feature/cart"));
  assert.notEqual(previewName("feature-cart"), previewName("feature/cart"));
  assert.match(previewName("foo/".repeat(90)), /^[a-z0-9-]{1,36}$/);
});

test("built Worker with disposable D1, R2 and a local email sink", async (t) => {
  const {
    db,
    mf,
    origin: base,
    mail,
    close,
  } = await startShop({ catalog: false });
  t.after(close);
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
  await t.test("both storefronts stay out of search during setup", async () => {
    const visitor = client();
    for (const locale of ["en", "sk"]) {
      const page = await visitor("/" + locale);
      assert.equal(page.status, 200);
      assert.match(
        await page.text(),
        /name="robots" content="noindex, nofollow"/,
      );
    }
  });

  await t.test("the design preview is absent from production", async () => {
    const visitor = client();
    for (const path of ["/en/design", "/sk/design/photos"]) {
      assert.equal((await visitor(path)).status, 404);
    }
  });

  const guest = client();
  const other = client();
  const user = client();
  const photo = await cameraJpeg("public/family.jpg");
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
  const save = async (name, value, request = guest) => {
    const response = await request(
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
    "concurrent cart changes persist together before an item is priced",
    async () => {
      await db
        .prepare(
          `INSERT INTO product (id, name, slug, size, status, files, configuration, pricing, image)
      VALUES ('sample','{"en":"Test print","sk":"Foto"}','{"en":"sample","sk":"fotka"}',
        '{"options":[{"dimensions":[100,150]}]}','active','{"piecePerFile":true}',
        '[{"id":"note","type":"textarea","name":{"en":"Note","sk":"Poznámka"}}]',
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
      assert.equal(item.price, undefined);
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
      assert.ok(Math.abs(info.height - (info.width * 2) / 3) <= 1);
      assert.equal((await other(path)).status, 404);
    },
  );

  await t.test(
    "an original over the guest preview limit retains its measurements and ignores supplied metadata",
    async () => {
      const bytes = Buffer.concat([photo, Buffer.alloc(12 * 1024 * 1024)]);
      const { url } = await (
        await guest("/api/s3/single-part", "POST", {
          ...metadata,
          fileSize: bytes.length,
        })
      ).json();
      assert.equal((await guest(url, "PUT", bytes)).status, 200);
      const s3Key = new URL(url, base).searchParams.get("key");
      await save("addFileToCartItemAction", {
        id: "large",
        name: "large.jpg",
        size: bytes.length,
        s3Key,
        hasThumbnail: true,
        metadata: {
          checksum: "not from storage",
          GPSLatitude: 50,
          SerialNumber: "private",
        },
      });
      const cart = JSON.parse(
        await db
          .prepare(
            `SELECT content FROM "guest-cart" WHERE json_extract(content,'$.items[0].id')='test'`,
          )
          .first("content"),
      );
      const file = cart.items[0].files.items.find(
        (item) => item.id === "large",
      );
      assert.equal(file.hasThumbnail, false);
      await checkRecord(file, bytes);
      assert.equal((await guest("/api/s3/thumbnail/" + s3Key)).status, 404);
    },
  );

  await t.test(
    "a successful PUT persists a staged photo without a browser callback",
    async () => {
      const read = async () =>
        JSON.parse(
          await db
            .prepare(
              `SELECT content FROM "guest-cart" WHERE json_extract(content,'$.items[0].id')='test'`,
            )
            .first("content"),
        );
      const staged = crypto.randomUUID();
      const response = await guest(
        "/en/order/item/test?productId=sample",
        "POST",
        [
          "test",
          "sample",
          [{ id: staged, name: "restored.jpg" }],
          (await read()).id,
        ],
        actionId("stageUploadsAction"),
      );
      assert.equal(response.status, 200);
      await response.text();
      const { url } = await (
        await guest("/api/s3/single-part", "POST", { ...metadata, staged })
      ).json();
      assert.equal((await guest(url, "PUT", photo)).status, 200);
      const line = (await read()).items[0];
      assert.equal(line.pendingUploads.length, 0);
      const [saved] = line.files.items.filter((f) => f.id === staged);
      assert.equal(saved.name, "restored.jpg");
      assert.equal(saved.s3Key, new URL(url, base).searchParams.get("key"));
      await checkRecord(saved, photo);
      const html = await (
        await guest("/en/order/item/test?productId=sample")
      ).text();
      assert.match(html, /restored\.jpg/);
      assert.doesNotMatch(
        html,
        /Fixture Camera|Private Author|Private Lens|ExposureTime|checksum/,
      );
      assert.ok(!html.includes(saved.metadata.checksum));
      assert.equal(
        (await other("/api/s3/download?key=" + saved.s3Key)).status,
        404,
      );
    },
  );

  await t.test(
    "a returning guest gets a fresh bag with the old files protected through grace",
    async () => {
      const row = await db
        .prepare(
          `SELECT id,content FROM "guest-cart" WHERE json_extract(content,'$.items[0].id')='test'`,
        )
        .first();
      const previous = JSON.parse(row.content);
      const key = previous.items[0].files.items[0].s3Key;
      previous.saved = new Date(Date.now() - 31 * 86400000).toISOString();
      await db
        .prepare('UPDATE "guest-cart" SET content=? WHERE id=?')
        .bind(JSON.stringify(previous, null, 2), row.id)
        .run();
      const response = await guest("/en/order");
      assert.equal(response.status, 200);
      await response.text();
      const content = await db
        .prepare('SELECT content FROM "guest-cart" WHERE id=?')
        .bind(row.id)
        .first("content");
      assert.notEqual(JSON.parse(content).id, previous.id);
      assert.equal(
        (await guest("/api/s3/download?key=" + encodeURIComponent(key))).status,
        404,
      );
      const grace = await db
        .prepare("SELECT since FROM retentionLog WHERE key=?")
        .bind("grace:" + key)
        .first("since");
      assert.equal(grace, Date.parse(previous.saved) + 30 * 86400000);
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
      assert.equal(mail.length, 1);
      const [message] = mail;
      assert.doesNotMatch(message.subject, /\[Preview\]/);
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
      assert.deepEqual(session.user.roles, ["customer"]);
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
      await save(
        "addFileToCartItemAction",
        {
          id: "multi-photo",
          name: "multi.jpg",
          size: a.length + b.length,
          s3Key: key,
          hasThumbnail: false,
        },
        user,
      );
      const cart = JSON.parse(
        await db
          .prepare(
            "SELECT cart FROM user WHERE email='customer@example.invalid'",
          )
          .first("cart"),
      );
      const file = cart.items.find((line) => line.id === "test").files.items[0];
      assert.equal(file.hasThumbnail, false);
      assert.equal(file.metadata.format, "image/jpeg");
      assert.equal(file.metadata.checksum, undefined);
      assert.match(file.metadata.multipartETag, /^[a-f0-9]{32}-2$/);
      assert.ok(
        !(
          await (await user("/en/order/item/test?productId=sample")).text()
        ).includes(file.metadata.multipartETag),
      );
    },
  );
});

async function previewSignIn(t, keys) {
  const sends = [];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: ".open-next/test-bundle/worker.js",
      cf: false,
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      d1Databases: ["DB"],
      bindings: {
        PIXEA_ENVIRONMENT: "preview",
        AUTH_TRUST_HOST: "true",
        AUTH_SECRET: randomBytes(32).toString("hex"),
        ...keys,
      },
      outboundService: async (request) => {
        sends.push({
          url: request.url,
          auth: request.headers.get("authorization"),
          body: await request.json(),
        });
        return Response.json({ id: "local-preview" });
      },
    }),
  );
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const sql of readFileSync("drizzle/d1/0000_initial.sql", "utf8").split(
    "--> statement-breakpoint",
  )) {
    if (sql.trim()) await db.prepare(sql).run();
  }
  const base = "http://localhost:" + (await mf.ready).port;
  const csrf = await fetch(base + "/api/auth/csrf");
  const { csrfToken } = await csrf.json();
  const start = await fetch(base + "/api/auth/signin/resend", {
    method: "POST",
    body: new URLSearchParams({
      email: "test@example.invalid",
      csrfToken,
      callbackUrl: "/en/order",
    }),
    headers: {
      origin: base,
      cookie: csrf.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; "),
    },
    redirect: "manual",
  });
  assert.equal(start.status, 302);
  return { location: start.headers.get("location") ?? "", sends };
}

test("preview never falls back to a production key", async (t) => {
  const { location, sends } = await previewSignIn(t, {
    AUTH_RESEND_KEY: "wrong-environment",
  });
  assert.match(location, /error=Configuration/);
  assert.equal(sends.length, 0);
});

test("preview sends a labelled sign-in code with its own key", async (t) => {
  const { location, sends } = await previewSignIn(t, {
    PIXEA_PREVIEW_RESEND_KEY: "preview-only",
  });
  assert.match(location, /verify-request/);
  assert.equal(sends.length, 1);
  assert.equal(sends[0].url, "https://api.resend.com/emails");
  assert.equal(sends[0].auth, "Bearer preview-only");
  assert.match(sends[0].body.subject, /^\[Preview\] /);
  assert.match(sends[0].body.text, /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
  assert.deepEqual([sends[0].body.to].flat(), ["test@example.invalid"]);
});
