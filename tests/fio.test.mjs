import { test } from "node:test";
import assert from "node:assert/strict";
import { startShop } from "../browser/local.mjs";
import { pollFio, syncFio } from "../src/shop/fio.ts";

const iban = "SK5983300000000000000001";
const now = Date.parse("2026-03-30T12:15:00Z");
const token = "a".repeat(64);
const row = (id, vs, amount, message = "") => ({
  column22: { value: id },
  column0: { value: "2026-03-30+0200" },
  column1: { value: amount },
  column14: { value: "EUR" },
  column5: vs === null ? null : { value: vs },
  column16: { value: message },
  column10: { value: "OTHER COMPANY" },
});
function statement(transaction, info = { iban, currency: "EUR" }) {
  return Response.json({
    accountStatement: { info, transactionList: { transaction } },
  });
}
async function shop(t) {
  const { db, close, mail } = await startShop();
  t.after(close);
  t.after(() => assert.equal(mail.length, 0));
  const env = {
    DB: db,
    PIXEA_ENVIRONMENT: "production",
    PIXEA_IBAN: iban,
    PIXEA_FIO_TOKEN: token,
  };
  for (const id of [1, 2, 3, 4, 5, 6]) {
    await db
      .prepare(
        `INSERT INTO "order"(id,reference,snapshot,total,email,created) VALUES(?,?,?,1230,'buyer@example.invalid','2026-03-30T10:00:00Z')`,
      )
      .bind(
        String(id),
        String(id).padStart(10, "0"),
        JSON.stringify({
          total: 1230,
          bank: { iban: id === 6 ? "other" : iban },
          checkout: { payment: "transfer" },
        }),
      )
      .run();
  }
  return { db, env };
}

test("Fio checks the bound EUR account first, rejects redirects, ignores previews and never puts bank data in errors", async (t) => {
  const { db, env } = await shop(t);
  const paths = [];
  const run = (i, response, cfg = env) =>
    syncFio(cfg, now + i * 60000, async (url, options) => {
      paths.push([
        url.replace(token, "TOKEN"),
        options.method,
        options.redirect,
        options.cache,
      ]);
      if (response instanceof Error) throw response;
      return response;
    });
  for (const config of [
    { PIXEA_ENVIRONMENT: "preview" },
    { PIXEA_FIO_TOKEN: "bad/token" },
    { PIXEA_IBAN: iban.slice(0, -1) + "0" },
  ]) {
    assert.equal(await run(0, null, { ...env, ...config }), "off");
  }
  assert.equal(paths.length, 0);
  assert.equal(
    await run(0, statement([], { iban: "unrelated", currency: "EUR" })),
    "mismatch",
  );
  assert.equal(
    await run(1, statement([], { iban, currency: "CZK" })),
    "unavailable",
  );
  assert.equal(await run(2, new Error("untrusted " + token)), "unavailable");
  assert.equal(
    await run(3, new Response("private", { status: 503 })),
    "unavailable",
  );
  assert.equal(
    await run(4, statement([row(41, "1", 12.3)]), {
      ...env,
      PIXEA_FIO_MODE: "match",
    }),
    "verified",
  );
  assert.equal(await run(5, statement([])), "idle");
  assert.deepEqual(paths[0], [
    "https://fioapi.fio.cz/v1/rest/periods/TOKEN/2026-03-30/2026-03-30/transactions.json",
    "GET",
    "manual",
    "no-store",
  ]);
  assert.equal(
    await db.prepare("SELECT count(*) n FROM bankMovement").first("n"),
    0,
  );
  assert.equal(
    await db.prepare('SELECT sum(paid) n FROM "order"').first("n"),
    0,
  );
  assert.ok(
    !JSON.stringify(await db.prepare("SELECT * FROM bankSync").all()).includes(
      token,
    ),
  );
});

test("Fio replays a missed window once and discards unrelated bank activity", async (t) => {
  const { db, env } = await shop(t);
  const cfg = { ...env, PIXEA_FIO_MODE: "match" };
  const rows = [
    row(10, 1, 12.3),
    row(11, 2, 8.05),
    row(12, 3, 12.3),
    row(13, "0000000003", 12.3),
    row(14, "555555", 12.3),
    row(15, null, 12.3),
    row(16, null, 12.3, "objednávka Pixea"),
    row(17, 4, -12.3),
    row(18, 6, 12.3),
  ];
  assert.equal(
    await syncFio(cfg, now, async () => statement(null)),
    "verified",
  );
  let calls = 0;
  const send = async () => {
    calls++;
    return statement(rows);
  };
  assert.equal(await syncFio(cfg, now + 30000, send), "busy");
  assert.deepEqual(
    (
      await Promise.all([
        syncFio(cfg, now + 60000, send),
        syncFio(cfg, now + 60000, send),
      ])
    ).sort(),
    ["busy", "synced"],
  );
  assert.equal(calls, 1);
  assert.equal(
    await syncFio(cfg, now + 120000, async () =>
      statement([row(19, 5, 0.011)]),
    ),
    "unavailable",
  );
  assert.equal(
    await db
      .prepare("SELECT lastSync FROM bankSync WHERE source='fio:complete'")
      .first("lastSync"),
    new Date(now + 60000).toISOString(),
  );
  let path;
  const next = async (url) => {
    path = url.split("/").slice(-3);
    const extra = Array.from({ length: 34 }, (_, i) =>
      row(100 + i, null, 5, "Pixea"),
    );
    return statement([...rows, ...extra]);
  };
  assert.equal(await syncFio(cfg, now + 2 * 86400000, next), "synced");
  assert.deepEqual(path, ["2026-03-29", "2026-04-01", "transactions.json"]);
  assert.equal(
    await syncFio(cfg, now + 2 * 86400000 + 60000, async () => statement([])),
    "synced",
  );
  const saved = (
    await db
      .prepare(
        "SELECT id,reason,reference,invoiceEvent FROM bankMovement ORDER BY rowid",
      )
      .all()
  ).results;
  assert.deepEqual(
    saved.slice(0, 7).map((i) => [i.id, i.reason]),
    [
      ["fio:10", "matched"],
      ["fio:11", "partial"],
      ["fio:12", "ambiguous"],
      ["fio:13", "ambiguous"],
      ["fio:16", "unknown"],
      ["fio:17", "reversal"],
      ["fio:18", "changed"],
    ],
  );
  assert.equal(saved.length, 41);
  assert.equal(saved.filter((i) => i.invoiceEvent).length, 1);
  assert.equal(
    await db.prepare('SELECT sum(paid) n FROM "order"').first("n"),
    1,
  );
  assert.equal(
    await db
      .prepare('SELECT settledCents FROM "order" WHERE id=1')
      .first("settledCents"),
    1230,
  );
});

test("the production minute trigger probes once and keeps payment and sweep jobs separate", async (t) => {
  const { build } = await import("esbuild");
  const {
    Miniflare,
    convertV4MiniflareOptions,
    Response: WorkerResponse,
  } = await import("miniflare");
  const { migrations } = await import("../scripts/migrations.mjs");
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
  let calls = 0;
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: bundle.outputFiles[0].text,
      compatibilityDate: "2026-07-01",
      compatibilityFlags: ["nodejs_compat"],
      cf: false,
      bindings: {
        PIXEA_ENVIRONMENT: "production",
        PIXEA_FIO_TOKEN: token,
        PIXEA_IBAN: iban,
        PIXEA_FIO_MODE: "match",
      },
      d1Databases: ["DB"],
      outboundService: async (request) => {
        calls++;
        assert.equal(request.method, "GET");
        assert.equal(new URL(request.url).hostname, "fioapi.fio.cz");
        return WorkerResponse.json({
          accountStatement: {
            info: { iban, currency: "EUR" },
            transactionList: { transaction: null },
          },
        });
      },
    }),
  );
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const file of migrations())
    for (const sql of file.sql.split("--> statement-breakpoint"))
      if (sql.trim()) await db.prepare(sql).run();
  const worker = await mf.getWorker();
  for (let n = 0; n < 2; n++)
    await worker.scheduled({ scheduledTime: Date.now(), cron: "* * * * *" });
  assert.equal(calls, 1);
  assert.equal(
    await db
      .prepare("SELECT cursor FROM bankSync WHERE source='fio:verified'")
      .first("cursor"),
    "ok",
  );
  assert.equal(
    await db.prepare("SELECT count(*) n FROM bankMovement").first("n"),
    0,
  );
});

test("Scheduled checks expose only status transitions, including a malformed production binding", async (t) => {
  const { db, env } = await shop(t);
  const check = async () =>
    await db
      .prepare("SELECT cursor FROM bankSync WHERE source='fio:status'")
      .first("cursor");
  const invalid = () => {
    throw Error("private diagnostic");
  };
  assert.equal(
    await pollFio({ ...env, PIXEA_ENVIRONMENT: "preview" }, now, invalid),
    "off",
  );
  assert.equal(await check(), null);
  await pollFio({ ...env, PIXEA_FIO_TOKEN: "bad" }, now, invalid);
  assert.equal(await check(), "configuration");
  await pollFio(env, now, invalid);
  assert.equal(await check(), "unavailable");
  await pollFio(
    { ...env, PIXEA_FIO_TOKEN: " " + token + " " },
    now + 60000,
    async () => statement([]),
  );
  assert.equal(await check(), "verified");
  assert.equal(await pollFio(env, now + 120000, invalid), "idle");
  assert.equal(await check(), "verified");
});
