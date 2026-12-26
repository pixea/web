import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { unzipSync } from "fflate";
import { startShop } from "./local.mjs";

test("500 originals across five free gallery downloads in the Worker", async (t) => {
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
  await db.prepare("INSERT INTO user(id) VALUES ('owner')").run();
  await db
    .prepare("INSERT INTO photographer (userId,enabled) VALUES ('owner',1)")
    .run();
  await db
    .prepare(
      "INSERT INTO gallery (id,photographerId,title,share,host) VALUES (?,'owner','Valley',?,?)",
    )
    .bind(album, share, host)
    .run();
  const ids = Array.from({ length: 500 }, () => crypto.randomUUID()).sort();
  const bytes = (n) => {
    const data = Buffer.alloc(4096, n % 256);
    data.writeUInt16LE(n);
    return data;
  };
  await db
    .prepare(
      "INSERT INTO galleryPhoto (id,galleryId,name,size,ready) SELECT value,?,'photo.jpg',4096,1 FROM json_each(?)",
    )
    .bind(album, JSON.stringify(ids))
    .run();
  for (let offset = 0; offset < ids.length; offset += 10) {
    await Promise.all(
      ids
        .slice(offset, offset + 10)
        .map((id, i) =>
          bucket.put("original/gallery/" + album + "/" + id, bytes(i + offset)),
        ),
    );
  }
  const route = origin + "/api/gallery/" + album + "?v=0";
  const cookie = "gallery-" + album + "=" + key;
  const read = (query) => fetch(route + query, { headers: { cookie } });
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
      assert.match(name, /^\d{3}-photo.jpg$/);
      assert.deepEqual(Buffer.from(content), bytes(index++));
    }
  }
  assert.equal(index, 500);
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
  await bucket.delete("original/gallery/" + album + "/" + ids[499]);
  assert.equal((await read("&part=5")).status, 409);
  await db.prepare("UPDATE photographer SET enabled=0").run();
  assert.equal((await read("&part=1")).status, 404);
});
