import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import { build } from "esbuild";
import { Miniflare, Response, convertV4MiniflareOptions } from "miniflare";
import { migrations } from "../scripts/migrations.mjs";

test("the persistent preview arms one alarm, scans R2 and sends only branded test mail", async (t) => {
  const { outputFiles } = await build({
    entryPoints: ["retention/preview.mjs"],
    bundle: true,
    format: "esm",
    platform: "node",
    external: ["cloudflare:workers"],
    write: false,
    plugins: [
      {
        name: "shop",
        setup(b) {
          b.onResolve({ filter: /\.open-next\/worker\.js$/ }, () => ({
            path: "app",
            namespace: "test",
          }));
          b.onLoad({ filter: /.*/, namespace: "test" }, () => ({
            contents: 'export default {fetch(){return new Response("OK")}}',
          }));
        },
      },
    ],
  });
  const mail = [];
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: outputFiles[0].text,
      compatibilityDate: "2026-07-01",
      compatibilityFlags: ["nodejs_compat"],
      cf: false,
      durableObjects: {
        CLOCK: { className: "PreviewRetention", useSQLite: true },
      },
      bindings: {
        AUTH_SECRET: "fixture",
        PIXEA_ENVIRONMENT: "preview",
        PIXEA_PREVIEW_RESEND_KEY: "preview-token",
      },
      d1Databases: ["DB"],
      r2Buckets: ["PHOTOS"],
      outboundService: async (request) => {
        assert.equal(request.url, "https://api.resend.com/emails");
        assert.equal(
          request.headers.get("authorization"),
          "Bearer preview-token",
        );
        mail.push(await request.json());
        return Response.json({ id: "test" });
      },
    }),
  );

  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const file of migrations())
    for (const s of file.sql.split("--> statement-breakpoint"))
      if (s.trim()) await db.prepare(s).run();
  const bucket = await mf.getR2Bucket("PHOTOS");
  await db
    .prepare(
      "INSERT INTO retentionLog VALUES('cleanup:2026-07-01',?,'pending','cleanup')",
    )
    .bind(Date.parse("2026-07-01"))
    .run();
  const key = "a".repeat(64) + "/" + crypto.randomUUID();
  await bucket.put("original/" + key, "test");
  const cart = {
    id: "test",
    locale: "en",
    saved: new Date(Date.now() - 2 * 86400000).toISOString(),
    items: [{ files: { items: [{ s3Key: key, size: 4 }] } }],
  };
  await db
    .prepare(
      "INSERT INTO user(id,email,emailVerified,reminderLocale,cart) VALUES('u','tester@example.invalid',1,'auto',?)",
    )
    .bind(JSON.stringify(cart))
    .run();
  for (let i = 0; i < 2; i++)
    assert.equal(
      await (
        await mf.dispatchFetch("https://dev.pixea.sk/en", {
          headers: { accept: "text/html" },
        })
      ).text(),
      "OK",
    );
  for (let i = 0; i < 80 && mail.length < 2; i++) await pause(100);
  assert.equal(mail.length, 2);
  const alert = mail.shift();
  assert.equal(alert.to, "info@pixea.sk");
  assert.equal(alert.subject, "[Preview] Pixea · Photo cleanup failed");
  assert.match(alert.text, /2026-07-01/);
  assert.equal(
    await db
      .prepare("SELECT state FROM retentionLog WHERE key='cleanup:2026-07-01'")
      .first("state"),
    "sent",
  );
  assert.match(mail[0].subject, /^\[Preview\]/);
  assert.match(mail[0].text, /https:\/\/dev\.pixea\.sk\//);
  assert.ok(
    await db
      .prepare("SELECT since FROM retentionLog WHERE key='cursor'")
      .first(),
  );
  for (const body of [mail[0].html, mail[0].text]) {
    assert.ok(body.includes("https://dev.pixea.sk/en/order/resume#"));
    assert.doesNotMatch(body, /Sign in|\/auth|tester@example/);
  }
  const stop = mail[0].headers["List-Unsubscribe"].slice(1, -1);
  assert.equal((await mf.dispatchFetch(stop)).status, 405);
  const post = { method: "POST", body: "List-Unsubscribe=One-Click" };
  assert.equal(
    (await mf.dispatchFetch(stop.replace("id=u", "id=x"), post)).status,
    403,
  );
  const preference = () =>
    db
      .prepare("SELECT reminderLocale FROM user WHERE id='u'")
      .first("reminderLocale");
  assert.equal(await preference(), "auto");
  assert.equal((await mf.dispatchFetch(stop, post)).status, 204);
  assert.equal(await preference(), null);
  assert.ok(await bucket.head("original/" + key));
});
