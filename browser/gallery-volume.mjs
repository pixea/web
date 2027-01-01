import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { Unzip, unzipSync } from "fflate";
import { startShop } from "./local.mjs";

async function fixture(t, name, size) {
  const { db, mf, origin, close } = await startShop({ catalog: false });
  t.after(close);
  const album = crypto.randomUUID();
  const bucket = await mf.getR2Bucket("PHOTOS");
  const host = new URL(origin).host;
  const share = crypto.randomUUID();
  const { AUTH_SECRET } = await mf.getBindings();
  const key = createHmac("sha256", AUTH_SECRET)
    .update(album + "." + host + "." + share)
    .digest("base64url");
  await db
    .prepare(
      "INSERT INTO user(id,emailVerified,roles) VALUES ('owner',1,json_array('customer','photographer'))",
    )
    .run();
  await db.prepare("INSERT INTO photographer (userId) VALUES ('owner')").run();
  await db
    .prepare(
      "INSERT INTO gallery (id,photographerId,title,share,host) VALUES (?,'owner','Valley',?,?)",
    )
    .bind(album, share, host)
    .run();
  const ids = Array.from({ length: 500 }, () => crypto.randomUUID()).sort();
  await db
    .prepare(
      "INSERT INTO galleryPhoto (id,galleryId,name,size,ready) SELECT value,?,?,?,1 FROM json_each(?)",
    )
    .bind(album, name, size, JSON.stringify(ids))
    .run();
  const route = origin + "/api/gallery/" + album + "?v=0";
  const cookie = "gallery-" + album + "=" + key;
  const read = (query, session) =>
    fetch(route + query, {
      headers: {
        cookie: session ? cookie + "; authjs.session-token=" + session : cookie,
      },
    });
  return {
    db,
    bucket,
    read,
    album,
    share,
    route,
    keys: ids.map((id) => "original/gallery/" + album + "/" + id),
  };
}

test("500 originals across five free gallery downloads in the Worker", async (t) => {
  const { db, bucket, keys, read } = await fixture(t, "photo.jpg", 4096);
  const bytes = (n) => {
    const data = Buffer.alloc(4096, n % 256);
    data.writeUInt16LE(n);
    return data;
  };
  for (let offset = 0; offset < keys.length; offset += 10) {
    await Promise.all(
      keys
        .slice(offset, offset + 10)
        .map((key, i) => bucket.put(key, bytes(i + offset))),
    );
  }
  const elapsed = performance.now();
  let length = 0;
  let index = 0;
  for (let i = 1; i <= 5; i++) {
    const response = await read("&part=" + i);
    assert.equal(response.status, 200);
    const raw = Buffer.from(await response.arrayBuffer());
    length += raw.byteLength;
    const entries = unzipSync(raw);
    assert.equal(Object.keys(entries).length, 100);
    for (const [name, content] of Object.entries(entries)) {
      assert.equal(name, String(index + 1).padStart(3, "0") + "-photo.jpg");
      assert.deepEqual(Buffer.from(content), bytes(index++));
    }
  }
  assert.equal(index, 500);
  const selected = await read("&part=1&locale=sk&only=0,99,102,499");
  assert.match(
    selected.headers.get("content-disposition"),
    /Valley-vyber-1-1\.zip/,
  );
  const picks = unzipSync(Buffer.from(await selected.arrayBuffer()));
  assert.deepEqual(Object.keys(picks), [
    "001-photo.jpg",
    "100-photo.jpg",
    "103-photo.jpg",
    "500-photo.jpg",
  ]);
  for (const [name, content] of Object.entries(picks)) {
    assert.deepEqual(Buffer.from(content), bytes(parseInt(name, 10) - 1));
  }
  t.diagnostic(
    JSON.stringify({
      size: length,
      ms: Math.round(performance.now() - elapsed),
    }),
  );
  const first = await read("&part=1");
  await first.body.cancel();
  const retry = await read("&part=1");
  assert.equal(
    Object.keys(unzipSync(Buffer.from(await retry.arrayBuffer()))).length,
    100,
  );
  await bucket.delete(keys[499]);
  assert.equal((await read("&part=5")).status, 409);
  await db
    .prepare("UPDATE user SET roles=json_array('customer') WHERE id='owner'")
    .run();
  assert.equal((await read("&part=1")).status, 404);
});

// Generate uncompressed 2,000 × 1,500 PNGs. A unique text chunk distinguishes
// byte-identical scenes without generating another 9 MB of pixel data.
function syntheticPng() {
  function chunk(type, bytes = Buffer.alloc(0)) {
    const data = Buffer.alloc(12 + bytes.length);
    data.writeUInt32BE(bytes.length);
    data.write(type, 4);
    bytes.copy(data, 8);
    data.writeUInt32BE(crc32(data.subarray(4, -4)), data.length - 4);
    return data;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2000);
  header.writeUInt32BE(1500, 4);
  header.set([8, 2], 8);
  const pixels = Buffer.alloc(6001 * 1500);
  for (let row = 0; row < 1500; row++) {
    pixels.fill(row % 256, row * 6001 + 1, (row + 1) * 6001);
  }
  const image = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels, { level: 0 })),
  ]);
  return (index) =>
    Buffer.concat([
      image,
      chunk("tEXt", Buffer.from("Title\0" + String(index).padStart(3, "0"))),
      chunk("IEND"),
    ]);
}

if (process.env.GALLERY_FULL_SIZE === "1") {
  test("stream over 4 GiB of generated originals and verify every file", async (t) => {
    const photo = syntheticPng();
    const size = photo(0).length;
    const { bucket, keys, read } = await fixture(t, "print.png", size);
    const expected = new Map();
    let bytes = 0;
    let index = 0;
    let elapsed = 0;
    for (let part = 1; part <= 5; part++) {
      // Only the current part occupies local R2 storage.
      const current = keys.slice(index, index + 100);
      for (const [offset, key] of current.entries()) {
        const file = photo(index + offset);
        expected.set(key, createHash("sha256").update(file).digest("hex"));
        await bucket.put(key, file);
      }
      const started = performance.now();
      const response = await read("&part=" + part);
      assert.equal(response.status, 200);
      const unzip = new Unzip((file) => {
        const hash = createHash("sha256");
        assert.equal(
          file.name,
          String(index + 1).padStart(3, "0") + "-print.png",
        );
        file.ondata = (error, chunk, done) => {
          assert.ifError(error);
          hash.update(chunk);
          if (done)
            assert.equal(hash.digest("hex"), expected.get(keys[index++]));
        };
        file.start();
      });
      for await (const chunk of response.body) {
        bytes += chunk.length;
        unzip.push(chunk);
      }
      unzip.push(new Uint8Array(), true);
      elapsed += performance.now() - started;
      assert.equal(index, part * 100);
      t.diagnostic(
        JSON.stringify({
          part,
          index,
          size,
          bytes,
          downloadMs: Math.round(elapsed),
        }),
      );
      await bucket.delete(current);
    }
    assert.ok(index * size > 2 ** 32);
  });
}

test("cancelling a signed-in ZIP leaves the invitation undelivered until a full retry", async (t) => {
  const size = 3 * 1024 * 1024;
  const { db, bucket, keys, read, album, share, route } = await fixture(
    t,
    "print.png",
    size,
  );
  const session = crypto.randomUUID();
  await db.batch([
    db
      .prepare(
        "INSERT INTO user(id,email,emailVerified,roles) VALUES ('client','client@example.invalid',?,json_array('customer'))",
      )
      .bind(Date.now()),
    db
      .prepare(
        "INSERT INTO session(sessionToken,userId,expires) VALUES (?,'client',?)",
      )
      .bind(session, Date.now() + 600000),
    db
      .prepare(
        "INSERT INTO galleryRecipient(galleryId,userId,invitation,locale) VALUES (?,'client',?,'en')",
      )
      .bind(album, share),
  ]);
  const downloaded = () =>
    db
      .prepare(
        "SELECT downloaded FROM galleryRecipient WHERE galleryId=? AND userId='client'",
      )
      .bind(album)
      .first("downloaded");
  for (const [i, key] of keys.slice(0, 8).entries())
    await bucket.put(key, Buffer.alloc(size, i));
  const query = "&part=1&only=0,1,2,3,4,5,6,7";
  const first = await read(query, session);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("content-type"), "application/zip");
  assert.match(first.headers.get("cache-control"), /private, no-store/);
  const reader = first.body.getReader();
  assert.ok((await reader.read()).value.length);
  const denied = await fetch(route + query);
  assert.equal(denied.status, 404);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(await downloaded(), null);
  await reader.cancel();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(await downloaded(), null);
  const retry = await read(query, session);
  let length = 0;
  for await (const chunk of retry.body) length += chunk.byteLength;
  assert.ok(length > 8 * size);
  assert.ok(await downloaded());
});
