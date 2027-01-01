import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { Unzip, unzipSync } from "fflate";
import { startShop } from "./local.mjs";
import { partLimits } from "../src/studios/delivery.ts";

// Sample only the workerd child of this test, never a developer's other
// Workers. Its RSS includes local D1 and R2, not just the application isolate.
function workerSampler() {
  if (process.platform !== "linux") return;
  const command = (name, ...args) =>
    spawnSync(name, args, { encoding: "utf8" }).stdout?.trim();
  const children = command(
    "ps",
    "--ppid",
    String(process.pid),
    "-o",
    "pid=,comm=",
  );
  const pid = children?.match(/^\s*(\d+)\s+workerd\s*$/m)?.[1];
  if (!pid) return;
  const tickMs = 1000 / Number(command("getconf", "CLK_TCK"));
  const pageSize = Number(command("getconf", "PAGESIZE"));
  if (!Number.isFinite(tickMs) || !pageSize) return;
  return () => {
    const stat = readFileSync("/proc/" + pid + "/stat", "utf8").split(" ");
    return {
      cpuMs: (Number(stat[13]) + Number(stat[14])) * tickMs,
      rss: Number(stat[23]) * pageSize,
    };
  };
}

async function fixture(t, name, size) {
  const { db, mf, origin, close } = await startShop({
    catalog: false,
    measureGallery: true,
  });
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
  const reads = async () => (await fetch(origin + "/__gallery-reads")).json();
  const sample = workerSampler();
  async function measure(label, expected, transfer, zip = true) {
    await reads();
    const before = sample?.();
    let peak = before?.rss;
    let nodePeak = process.memoryUsage.rss();
    const poll = () => {
      if (sample) peak = Math.max(peak, sample().rss);
      nodePeak = Math.max(nodePeak, process.memoryUsage.rss());
    };
    const timer = setInterval(poll, 100);
    const cpu = process.cpuUsage();
    const start = performance.now();
    let bytes;
    try {
      bytes = await transfer();
    } finally {
      clearInterval(timer);
    }
    const ms = Math.round(performance.now() - start);
    const client = process.cpuUsage(cpu);
    poll();
    const worker = sample?.();
    const { head, get } = await reads();
    assert.deepEqual(head.sort(), zip ? expected.toSorted() : []);
    assert.deepEqual(get, expected);
    const stats = {
      label,
      bytes,
      ms,
      heads: head.length,
      gets: get.length,
      nodeCpuMs: Math.round((client.user + client.system) / 1000),
      nodePeak,
      ...(worker && {
        workerCpuMs: worker.cpuMs - before.cpuMs,
        workerStart: before.rss,
        workerPeak: peak,
      }),
    };
    t.diagnostic(JSON.stringify(stats));
    return stats;
  }
  return {
    db,
    bucket,
    read,
    reads,
    measure,
    album,
    share,
    route,
    keys: ids.map((id) => "original/gallery/" + album + "/" + id),
  };
}

test("500 originals across five free gallery downloads in the Worker", async (t) => {
  const { db, bucket, keys, read, reads, measure, share } = await fixture(
    t,
    "photo.jpg",
    4096,
  );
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
  async function part(query, expected, filename) {
    const response = await read(query);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /private, no-store/);
    assert.ok(response.headers.get("content-disposition").endsWith(filename));
    const raw = Buffer.from(await response.arrayBuffer());
    assert.equal(
      Number(response.headers.get("content-length")),
      raw.byteLength,
    );
    const entries = unzipSync(raw);
    assert.deepEqual(
      Object.keys(entries),
      expected.map((i) => String(i + 1).padStart(3, "0") + "-photo.jpg"),
    );
    for (const [name, content] of Object.entries(entries)) {
      assert.deepEqual(Buffer.from(content), bytes(parseInt(name, 10) - 1));
    }
    return raw.byteLength;
  }
  const all = keys.map((_, i) => i);
  const delivery = await measure("guest, all 500", keys, async () => {
    let length = 0;
    for (let i = 0; i < 5; i++) {
      length += await part(
        "&part=" + (i + 1),
        all.slice(i * 100, i * 100 + 100),
        "Valley-" + (i + 1) + "-5.zip",
      );
    }
    return length;
  });
  assert.equal(delivery.bytes, 2_107_110);
  assert.equal((await read("&part=6")).status, 404);
  const direct = "&photo=" + keys[499].split("/").at(-1);
  await measure(
    "guest, single",
    [keys[499]],
    async () => {
      const original = await read(direct);
      assert.equal(original.status, 200);
      assert.match(original.headers.get("content-disposition"), /''photo.jpg$/);
      assert.equal(Number(original.headers.get("content-length")), 4096);
      const raw = Buffer.from(await original.arrayBuffer());
      assert.deepEqual(raw, bytes(499));
      return raw.byteLength;
    },
    false,
  );
  const picks = [0, 99, 102, 499];
  const selection = "&locale=sk&only=" + picks.join(",");
  await measure(
    "guest, four favourites",
    picks.map((i) => keys[i]),
    () => part("&part=1" + selection, picks, "Valley-vyber-1-1.zip"),
  );
  const chosen = [...all.filter((i) => i % 5 === 0), 499];
  const only = "&only=" + chosen.join(",");
  await measure(
    "guest, 101 favourites",
    chosen.map((i) => keys[i]),
    async () =>
      (await part(
        "&part=1" + only,
        chosen.slice(0, 100),
        "Valley-favourites-1-2.zip",
      )) +
      (await part(
        "&part=2" + only,
        chosen.slice(100),
        "Valley-favourites-2-2.zip",
      )),
  );
  for (const table of ["session", "guest-cart", "order"]) {
    assert.equal(
      await db
        .prepare('SELECT count(*) FROM "' + table + '"')
        .first("count(*)"),
      0,
    );
  }

  await bucket.delete(keys[499]);
  assert.equal((await read("&part=5")).status, 409);
  assert.equal((await read("&part=1" + selection)).status, 409);
  assert.equal((await read(direct)).status, 409);
  const missing = await reads();
  assert.deepEqual(missing.get, [keys[499]]);
  await bucket.put(keys[499], bytes(499).subarray(1));
  assert.equal((await read("&part=5")).status, 409);
  assert.equal((await read(direct)).status, 409);
  await reads();
  await bucket.put(keys[499], bytes(499));
  const denied = async () => {
    for (const query of [direct, "&part=1", "&part=1" + selection]) {
      assert.equal((await read(query)).status, 404);
    }
    assert.deepEqual(await reads(), { head: [], get: [] });
  };
  await db.prepare("UPDATE gallery SET share=NULL").run();
  await denied();
  await db.prepare("UPDATE gallery SET share=?").bind(share).run();
  await db
    .prepare("UPDATE user SET roles=json_array('customer') WHERE id='owner'")
    .run();
  await denied();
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
  // Reach both part limits together using a private ancillary PNG chunk.
  const title = (index) =>
    chunk("tEXt", Buffer.from("Title\0" + String(index).padStart(3, "0")));
  const end = chunk("IEND");
  const padding = chunk(
    "paDd",
    Buffer.alloc(10_000_000 - image.length - title(0).length - end.length - 12),
  );
  return (index) => Buffer.concat([image, padding, title(index), end]);
}

if (process.env.GALLERY_FULL_SIZE === "1") {
  test("stream over 4 GiB of generated originals and verify every file", async (t) => {
    const photo = syntheticPng();
    const size = photo(0).length;
    const { bucket, keys, read, measure } = await fixture(t, "print.png", size);
    assert.equal(size * partLimits.files, partLimits.bytes);
    const results = [];
    let index = 0;
    for (let part = 1; part <= 5; part++) {
      // Only the current part occupies local R2 storage.
      const expected = new Map();
      const current = keys.slice(index, index + 100);
      for (const [offset, key] of current.entries()) {
        const file = photo(index + offset);
        expected.set(key, createHash("sha256").update(file).digest("hex"));
        await bucket.put(key, file);
      }
      const stats = await measure("full part " + part, current, async () => {
        let bytes = 0;
        const response = await read("&part=" + part);
        assert.equal(response.status, 200);
        assert.match(
          response.headers.get("content-disposition"),
          new RegExp("Valley-" + part + "-5\\.zip"),
        );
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
        assert.equal(bytes, Number(response.headers.get("content-length")));
        assert.equal(bytes, 1_000_011_822);
        assert.equal(index, part * 100);
        return bytes;
      });
      results.push(stats);
      await bucket.delete(current);
    }
    assert.equal(index, keys.length);
    assert.ok(index * size > 2 ** 32);
    assert.equal(
      results.reduce((sum, p) => sum + p.bytes, 0),
      5_000_059_110,
    );
  });
}

test("cancelling a signed-in ZIP leaves the invitation undelivered until a full retry", async (t) => {
  const size = 3 * 1024 * 1024;
  const { db, bucket, keys, read, reads, measure, album, share, route } =
    await fixture(t, "print.png", size);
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
  const cancelled = await reads();
  assert.equal(cancelled.head.length, 8);
  assert.ok(cancelled.get.length > 0 && cancelled.get.length < 8);
  assert.deepEqual(cancelled.get, keys.slice(0, cancelled.get.length));
  await measure("signed-in retry", keys.slice(0, 8), async () => {
    const retry = await read(query, session);
    assert.equal(retry.status, 200);
    const raw = Buffer.from(await retry.arrayBuffer());
    assert.equal(Number(retry.headers.get("content-length")), raw.byteLength);
    const files = unzipSync(raw);
    assert.equal(Object.keys(files).length, 8);
    for (let i = 0; i < 8; i++) {
      const file = files["00" + (i + 1) + "-print.png"];
      assert.ok(Buffer.alloc(size, i).equals(file));
    }
    return raw.byteLength;
  });
  assert.ok(await downloaded());
});
