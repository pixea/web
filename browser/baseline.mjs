import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { startShop } from "./local.mjs";

const shop = await startShop();
const { origin, db, mail } = shop;
const manifest = JSON.parse(
  readFileSync(".next/server/server-reference-manifest.json", "utf8"),
);
const action = Object.keys(manifest.node).find(
  (key) => manifest.node[key].exportedName === "addFileToCartItemAction",
);
const times = new Map(),
  failures = [],
  keys = new Set();
let requests = 0;
function record(name, start) {
  if (!times.has(name)) times.set(name, []);
  times.get(name).push(performance.now() - start);
}

async function visit(locale, upload) {
  const sk = locale === "sk";
  const order = sk ? "/sk/objednavka" : "/en/order";
  const item = crypto.randomUUID();
  const editor =
    order + (sk ? "/polozka/" : "/item/") + item + "?productId=sample";
  let cookie;
  async function measure(name, path, method = "GET", data, headers = {}) {
    const url = new URL(path, origin);
    assert.equal(url.origin, origin);
    const start = performance.now();
    requests++;
    const res = await fetch(url, {
      method,
      body: data,
      redirect: "manual",
      headers: { origin, ...headers, ...(cookie ? { cookie } : {}) },
    });
    const text = await res.text();
    record(name, start);
    assert.equal(res.status, 200, name + " HTTP " + res.status);
    const cart = res.headers
      .getSetCookie()
      .find((c) => c.startsWith("cartId="));
    if (cart) cookie = cart.split(";")[0];
    return text;
  }
  await measure(locale + " order", order);
  assert.ok(cookie);
  await measure(
    locale + " product",
    sk ? "/sk/produkt/tlac-fotografii" : "/en/product/photo-print",
  );
  await measure(locale + " editor", editor);
  await measure(locale + " warm editor", editor);
  if (!upload) return;
  const photos = await Promise.all(
    Array.from({ length: 6 }, (_, index) =>
      sharp({
        create: {
          width: 640,
          height: 480,
          channels: 3,
          background: { r: 35 * index, g: 90, b: 55 },
        },
      })
        .jpeg()
        .toBuffer(),
    ),
  );
  const start = performance.now();
  await Promise.all(
    photos.map(async (photo, i) => {
      const { url } = JSON.parse(
        await measure(
          "authorize",
          "/api/s3/single-part",
          "POST",
          JSON.stringify({ contentType: "image/jpeg", fileSize: photo.length }),
          { "content-type": "application/json" },
        ),
      );
      const s3Key = new URL(url, origin).searchParams.get("key");
      assert.ok(s3Key && !keys.has(s3Key));
      keys.add(s3Key);
      await measure("upload", url, "PUT", photo, {
        "content-type": "image/jpeg",
      });
      const file = {
        id: crypto.randomUUID(),
        name: i + ".jpg",
        size: photo.length,
        s3Key,
        hasThumbnail: false,
      };
      await measure(
        "attach + quote",
        editor,
        "POST",
        JSON.stringify([item, "sample", file]),
        {
          "next-action": action,
          "content-type": "text/plain;charset=UTF-8",
          accept: "text/x-component",
        },
      );
      await measure("thumbnail", "/api/s3/thumbnail/" + s3Key);
    }),
  );
  record("six photos", start);
  const cart = JSON.parse(
    await db
      .prepare('SELECT content FROM "guest-cart" WHERE id=?')
      .bind(cookie.slice(7))
      .first("content"),
  );
  const [line] = cart.items;
  assert.equal(line.files.items.length, 6);
  assert.equal(new Set(line.files.items.map((file) => file.s3Key)).size, 6);
  assert.equal(line.price, 12);
}

try {
  assert.ok(action);
  for (let i = 0; i < 20; i++) {
    for (const locale of ["en", "sk"]) {
      try {
        await visit(locale, i < 5);
      } catch (error) {
        failures.push({ locale, i, reason: error.message });
      }
    }
  }
  const metrics = {};
  for (const [name, values] of times) {
    values.sort((a, b) => a - b);
    const quantile = (p) =>
      Math.round(values[Math.ceil(values.length * p) - 1] * 10) / 10;
    metrics[name] = {
      n: values.length,
      p50: quantile(0.5),
      p95: quantile(0.95),
    };
  }
  console.log(
    JSON.stringify(
      {
        revision: execFileSync("git", ["rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim(),
        requests,
        retries: 0,
        failures,
        uniquePhotos: keys.size,
        emails: mail.length,
        milliseconds: metrics,
      },
      null,
      2,
    ),
  );
  assert.deepEqual(failures, []);
  assert.equal(keys.size, 60);
  assert.equal(mail.length, 0);
} finally {
  await shop.close();
}
