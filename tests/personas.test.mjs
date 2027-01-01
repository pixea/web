import { withPersonas } from "../retention/personas.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions, Response } from "miniflare";
import { migrations } from "../scripts/migrations.mjs";
import { readFileSync } from "node:fs";

const origin = "https://dev.pixea.sk";
const path = "/_pixea/testing";
const cookie = "__Secure-authjs.session-token=operator";

test("production and feature Workers cannot import the dev toolbar", async () => {
  for (const entry of ["streaming/worker.js", "retention/worker.mjs"]) {
    const { metafile } = await build({
      entryPoints: [entry],
      bundle: true,
      metafile: true,
      platform: "node",
      format: "esm",
      external: ["cloudflare:*", "*/.open-next/worker.js"],
      write: false,
    });
    assert.ok(
      !Object.keys(metafile.inputs).some((file) =>
        /\/(personas|toolbar)\.mjs$/.test(file),
      ),
    );
  }
  assert.ok(
    !readFileSync(".open-next/test-bundle/worker.js", "utf8").includes(path),
  );
});

test("persistent dev requires a live verified admin, isolates accounts and uses a real gallery", async (t) => {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
 import {withPersonas} from "./retention/personas.mjs";
 export default {fetch(req,env){return withPersonas(req,env,async r=>{
 const value=r.headers.get("cookie")?.match(/__Secure-authjs.session-token=([^;]+)/)?.[1];
 const user=value && await env.DB.prepare("SELECT user.id,json(roles) roles FROM user JOIN session ON user.id=session.userId WHERE sessionToken=?").bind(value).first();
 return new Response("<html><head></head><body>"+JSON.stringify(user ? {...user,roles: JSON.parse(user.roles)} : null)+"</body></html>",{headers:{"Content-Type":"text/html"}})
 })}}
 `,
    },
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
  });
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: outputFiles[0].text,
      compatibilityDate: "2026-07-01",
      compatibilityFlags: ["nodejs_compat"],
      cf: false,
      d1Databases: ["DB"],
      r2Buckets: ["PHOTOS"],
      bindings: { AUTH_SECRET: "test", PIXEA_ENVIRONMENT: "preview" },
      serviceBindings: {
        ASSETS: () =>
          new Response("sample", { headers: { "content-type": "image/jpeg" } }),
      },
    }),
  );
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const file of migrations())
    for (const s of file.sql.split("--> statement-breakpoint"))
      if (s.trim()) await db.prepare(s).run();
  const sql = (s) => db.prepare(s).run();
  await sql(
    "INSERT INTO user(id,email,roles) VALUES('tester','tester@example.org',json_array('customer'))",
  );
  await sql(
    "INSERT INTO session(sessionToken,userId,expires) VALUES('operator','tester',9999999999999)",
  );
  let jar = cookie;
  const post = (role, from = origin, host = origin) =>
    mf.dispatchFetch(host + path, {
      method: "POST",
      headers: {
        cookie: jar,
        origin: from,
        "sec-fetch-site": "same-origin",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "role=" + role,
      redirect: "manual",
    });
  const page = async () =>
    (
      await mf.dispatchFetch(origin + "/en", {
        headers: { cookie: jar, accept: "text/html" },
      })
    ).text();
  assert.equal((await post("admin")).status, 404);
  await sql("UPDATE user SET roles=json_array('customer','admin')");
  assert.equal((await post("admin")).status, 404);
  await sql("UPDATE user SET emailVerified=1");
  assert.match(await page(), /script defer/);
  assert.equal((await post("admin", "https://other.invalid")).status, 404);
  assert.equal((await post("admin", origin, "https://pixea.sk")).status, 404);
  assert.equal((await post("tester")).status, 404);
  const choose = async (role) => {
    const response = await post(role);
    assert.equal(response.status, 303);
    jar = cookie + "; " + response.headers.get("set-cookie").split(";")[0];
    return response.headers.get("location");
  };
  await choose("admin");
  assert.match(await page(), /"roles":\["customer","admin"\]/);
  assert.doesNotMatch(await page(), /tester/);
  await choose("customer");
  const customer = await page();
  const valid = jar;
  jar = jar.replace("customer.", "admin.");
  assert.equal((await post("admin")).status, 404);
  assert.doesNotMatch(await page(), /script defer/);
  jar = valid;
  const script = await mf.dispatchFetch(origin + path, {
    headers: { cookie: jar, "sec-fetch-dest": "script" },
  });
  assert.equal(script.status, 200);
  assert.match(await script.text(), /Gallery client/);
  assert.match(customer, /"roles":\["customer"\]/);
  await choose("photographer");
  assert.notEqual(await page(), customer);
  assert.equal(
    (
      await db
        .prepare(
          "SELECT count(*) n FROM photographer JOIN user ON user.id=userId, json_each(user.roles) r WHERE r.value='photographer'",
        )
        .first()
    ).n,
    1,
  );
  assert.match(await choose("client"), /gallery#.{36}\.[\w-]{43}$/);
  assert.equal(
    (
      await db
        .prepare("SELECT count(*) n FROM galleryPhoto WHERE ready")
        .first()
    ).n,
    2,
  );
  await choose("guest");
  assert.match(await page(), /body>null/);
  await choose("customer");
  assert.equal(await page(), customer);
  await choose("self");
  assert.match(await page(), /tester/);
  await choose("customer&fresh=yes");
  assert.notEqual(await page(), customer);
  await sql("DELETE FROM session WHERE sessionToken='operator'");
  assert.equal((await post("admin")).status, 404);
  assert.doesNotMatch(await page(), /script defer/);
});

test("even a misplaced dev entry fails closed outside a clean preview", async () => {
  for (const settings of [
    { PIXEA_ENVIRONMENT: "production" },
    { PIXEA_ENVIRONMENT: "local" },
    { AUTH_RESEND_KEY: "production" },
    { PIXEA_FIO_TOKEN: "live" },
  ]) {
    const res = await withPersonas(
      new Request(origin + path, { method: "POST", headers: { cookie } }),
      { AUTH_SECRET: "dummy", PIXEA_ENVIRONMENT: "preview", ...settings },
      () => assert.fail("Unexpected app dispatch"),
    );
    assert.equal(res.status, 404);
  }
});
