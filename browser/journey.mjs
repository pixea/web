import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { scenario } from "./scenario.mjs";
import { startShop } from "./local.mjs";

test("guest upload survives reload and stays private", async (t) => {
  const shop = await startShop();
  t.after(shop.close);
  const { origin, db, mail } = shop;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage();
  const result = await scenario(
    { page, context, browser },
    { origin, suite: "upload" },
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(result.warnings, []);
  const row = await db
    .prepare('SELECT id, content, created, updated FROM "guest-cart"')
    .first();
  const cart = JSON.parse(row.content);
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0].productId, "sample");
  assert.equal(cart.items[0].files.items.length, 1);
  const [photo] = cart.items[0].files.items;
  const stranger = await browser.newContext();
  const original = "/download?key=" + encodeURIComponent(photo.s3Key);
  const paths = ["/thumbnail/" + photo.s3Key, original];
  const expected = new Map();
  for (const path of paths) {
    const url = origin + "/api/s3" + path;
    const response = await context.request.get(url);
    assert.equal(response.status(), 200);
    const bytes = await response.body();
    assert.ok(bytes.length);
    expected.set(path, bytes);
    assert.equal((await stranger.request.get(url)).status(), 404);
  }
  assert.deepEqual(mail, []);

  await t.test(
    "recover a synthetic bag and its files into a fresh shop",
    async (t) => {
      // Only the disposable single-bag fixture is quiescent and small enough
      // for an in-memory copy. This does not exercise provider backups.
      const source = await shop.mf.getR2Bucket("PHOTOS");
      const page = await source.list();
      assert.equal(page.truncated, false);
      const snapshot = [];
      for (const { key } of page.objects) {
        const file = await source.get(key);
        const { httpMetadata, customMetadata } = file;
        snapshot.push({
          key,
          bytes: await file.arrayBuffer(),
          httpMetadata,
          customMetadata,
        });
      }
      assert.ok(snapshot.length);

      const restored = await startShop();
      t.after(restored.close);
      assert.notEqual(restored.origin, origin);
      const target = await restored.mf.getR2Bucket("PHOTOS");
      await restored.db
        .prepare(
          'INSERT INTO "guest-cart" (id,content,created,updated) VALUES (?,?,?,?)',
        )
        .bind(row.id, row.content, row.created, row.updated)
        .run();
      // A recovered database row on its own cannot restore the original.
      assert.equal((await target.list()).objects.length, 0);
      const download = restored.origin + "/api/s3" + original;
      assert.equal((await context.request.get(download)).status(), 404);
      for (const { key, bytes, httpMetadata, customMetadata } of snapshot) {
        await target.put(key, bytes, { httpMetadata, customMetadata });
      }
      for (const path of paths) {
        const url = restored.origin + "/api/s3" + path;
        const response = await context.request.get(url);
        assert.equal(response.status(), 200);
        assert.equal(response.headers()["cache-control"], "private, no-store");
        assert.ok((await response.body()).equals(expected.get(path)));
        assert.equal((await stranger.request.get(url)).status(), 404);
      }
      assert.deepEqual(restored.mail, []);
    },
  );
});
