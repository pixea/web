import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { configurePreviewBase, previewBase } from "../scripts/preview-base.mjs";
import { inspect } from "../scripts/infrastructure.mjs";
import { planBuilds } from "../scripts/builds.mjs";
import { baseConfig, checkBuild, targetConfig } from "../scripts/targets.mjs";
import { previewConfig, previewName } from "../scripts/preview.mjs";
import builds from "../infra/builds.json" with { type: "json" };
import targets from "../infra/cloudflare.json" with { type: "json" };

const config = baseConfig();
const ids = {
  preview: "12345678-0000-0000-0000-000000000001",
  production: "12345678-0000-0000-0000-000000000002",
};
const inventory = structuredClone(targets);
for (const [env, id] of Object.entries(ids)) {
  inventory[env].databaseFingerprint = createHash("sha256")
    .update(id)
    .digest("hex");
}
const worker = { name: inventory.worker, id: "shared" };

test("production and branch builds use distinct DB, R2, hosts and secret policy", () => {
  const prod = targetConfig(config, "production", ids.production, inventory);
  const preview = targetConfig(config, "preview", ids.preview, inventory);
  assert.equal(prod.name, "pixea-production");
  assert.equal(prod.d1_databases[0].database_id, ids.production);
  assert.equal(prod.r2_buckets[0].jurisdiction, "eu");
  assert.deepEqual(prod.secrets.required, ["AUTH_SECRET", "AUTH_RESEND_KEY"]);
  assert.equal(prod.vars.AUTH_URL, "https://pixea.sk");
  assert.equal(preview.name, prod.name);
  assert.equal(preview.d1_databases, undefined);
  assert.equal(preview.r2_buckets, undefined);
  assert.equal(preview.secrets, undefined);
  assert.equal(prod.previews, undefined);
  assert.equal(preview.build, undefined);
  assert.equal(prod.build, undefined);
  assert.equal(preview.previews.d1_databases[0].database_id, ids.preview);
  assert.equal(
    preview.previews.r2_buckets[0].bucket_name,
    "pixea-photos-preview",
  );
  assert.equal(preview.previews.images.binding, "IMAGES");
  assert.equal(preview.previews.vars.PIXEA_ENVIRONMENT, "preview");
  assert.doesNotMatch(
    JSON.stringify(preview.previews),
    /AUTH_SECRET|RESEND|production|pixea\.sk/,
  );
  assert.equal(prod.workers_dev, false);
  assert.equal(prod.preview_urls, false);
  assert.equal(prod.routes, undefined);
});

test("reject missing, swapped, overlapping and unrecognized bindings", () => {
  assert.throws(() => previewConfig(config));
  for (const id of [
    undefined,
    ids.production,
    "bad",
    ids.preview.replace(/1$/, "3"),
  ]) {
    assert.throws(() => targetConfig(config, "preview", id, inventory));
  }
  assert.throws(() =>
    targetConfig(config, "production", ids.preview, inventory),
  );
  const clone = structuredClone(inventory);
  clone.production.bucket = clone.preview.bucket;
  assert.throws(() =>
    targetConfig(config, "production", ids.production, clone),
  );
  for (const delta of [
    { name: "pixea-preview" },
    { build: undefined },
    { route: "pixea.sk/*" },
    { routes: [] },
    { workers_dev: true },
    { vars: { ...config.vars, AUTH_RESEND_KEY: "example" } },
    { secrets: { required: ["AUTH_SECRET"] } },
    { r2_buckets: [] },
    { d1_databases: [] },
  ]) {
    assert.throws(() =>
      targetConfig({ ...config, ...delta }, "preview", ids.preview, inventory),
    );
  }
});

test("reject crossed CI contexts and app secrets during the build", () => {
  const main = {
    WORKERS_CI: "1",
    WORKERS_CI_BRANCH: "main",
    WORKERS_CI_COMMIT_SHA: "a".repeat(40),
  };
  checkBuild("production", main);
  checkBuild("preview", { WORKERS_CI_BRANCH: "feature/test" });
  for (const branch of [
    "refs/heads/main",
    "MAIN",
    " prod",
    "production",
    "HEAD",
  ])
    assert.throws(() => previewName(branch));
  for (const delta of [
    { WORKERS_CI_BRANCH: "feature" },
    { WORKERS_CI_COMMIT_SHA: "" },
    { WORKERS_CI: "" },
    { WRANGLER_CI_OVERRIDE_NAME: "pixea-preview" },
    { PIXEA_PREVIEW_RESEND_KEY: "example" },
    { PIXEA_PREVIEW_D1_ID: ids.preview },
  ]) {
    assert.throws(() => checkBuild("production", { ...main, ...delta }));
  }
  for (const delta of [
    { WORKERS_CI: "1", WORKERS_CI_BRANCH: "feature/test" },
    { AUTH_SECRET: "example" },
    { AUTH_RESEND_KEY: "example" },
    { PIXEA_PREVIEW_RESEND_KEY: "example" },
    { PIXEA_PRODUCTION_D1_ID: ids.production },
  ]) {
    assert.throws(() => checkBuild("preview", delta));
  }
});

function resources({ full = true, exposed = false } = {}) {
  const values = Object.entries(inventory).filter(
    ([env]) => env === "preview" || (full && env === "production"),
  );
  return async ({ method, path, headers }) => {
    assert.equal(method, "GET");
    if (path === "/workers/workers") return full ? [worker] : [];
    if (path === "/d1/database")
      return values.map(([env, t]) => ({
        name: t.database,
        uuid: ids[env],
        jurisdiction: "eu",
      }));
    if (path === "/r2/buckets")
      return {
        buckets: values
          .filter(([, t]) => t.jurisdiction === headers?.["cf-r2-jurisdiction"])
          .map(([, t]) => ({ name: t.bucket })),
      };
    if (path.endsWith("/managed")) return { enabled: exposed };
    if (path.endsWith("/custom")) return { domains: [] };
    throw Error(path);
  };
}
test("plans are read-only and additive, fail on public storage and converge", async () => {
  const empty = await inspect(resources({ full: false }), inventory);
  assert.deepEqual(
    empty.create.map((op) => [op.method, op.body.name]),
    [
      ["POST", "pixea-production"],
      ["POST", "pixea-photos-production"],
      ["POST", "pixea-production"],
    ],
  );
  assert.equal(empty.create[0].body.jurisdiction, "eu");
  assert.equal(empty.create[1].headers["cf-r2-jurisdiction"], "eu");
  assert.deepEqual(await inspect(resources(), inventory), { ids, create: [] });
  await assert.rejects(
    inspect(resources({ exposed: true }), inventory),
    /private/,
  );
});

test("Previews Base fills missing bindings without rotating or exposing secrets", async () => {
  const env = {};
  let writes = 0;
  const request = async ({ method, path, body, headers }) => {
    assert.equal(path, "/workers/workers/pixea-production");
    if (method === "GET") return { ...worker, previews_base_config: { env } };
    assert.equal(method, "PATCH");
    assert.equal(headers["Content-Type"], "application/merge-patch+json");
    assert.deepEqual(Object.keys(body), ["previews_base_config"]);
    const patch = body.previews_base_config.env;
    assert.equal(patch.PIXEA_PREVIEW_RESEND_KEY, undefined);
    assert.equal(patch.AUTH_RESEND_KEY, undefined);
    assert.match(patch.AUTH_SECRET.text, /^[a-f0-9]{64}$/);
    Object.assign(env, patch, { AUTH_SECRET: { type: "secret_text" } });
    writes++;
  };
  const pending = await configurePreviewBase(request, inventory, ids);
  assert.equal(writes, 0);
  assert.equal(pending.generateAuth, true);
  assert.equal(pending.add.DB.database_id, ids.preview);
  assert.equal(pending.add.PHOTOS.bucket_name, inventory.preview.bucket);
  const applied = await configurePreviewBase(request, inventory, ids, true);
  assert.deepEqual(applied, {
    add: {},
    generateAuth: false,
    missingMailKey: true,
  });
  env.PIXEA_PREVIEW_RESEND_KEY = { type: "secret_text" };
  assert.equal(
    (await configurePreviewBase(request, inventory, ids, true)).missingMailKey,
    false,
  );
  assert.equal(writes, 1);
});

test("Previews Base rejects crossed resources or plaintext keys", () => {
  for (const env of [
    { DB: { type: "d1", database_id: ids.production } },
    { PHOTOS: { type: "r2_bucket", bucket_name: inventory.production.bucket } },
    { PIXEA_ENVIRONMENT: { type: "plain_text", text: "production" } },
    { AUTH_RESEND_KEY: { type: "secret_text" } },
    { PIXEA_PREVIEW_RESEND_KEY: { type: "plain_text" } },
  ])
    assert.throws(() =>
      previewBase({ ...worker, previews_base_config: { env } }, inventory, ids),
    );
});

test("main connects once without any legacy Worker or automatic previews", async () => {
  const bindings = [
    { type: "secret_text", name: "AUTH_SECRET" },
    { name: "PIXEA_ENVIRONMENT", text: "production" },
    { name: "DB", database_id: ids.production },
    {
      name: "PHOTOS",
      bucket_name: inventory.production.bucket,
      jurisdiction: "eu",
    },
  ];
  const triggers = [];
  let live;
  const request = async ({ method, path }) => {
    assert.equal(method, "GET");
    switch (path) {
      case "/workers/workers/pixea-production":
        return worker;
      case "/workers/scripts/pixea-production/settings":
        return { bindings };
      case "/builds/workers/shared/triggers":
        return triggers;
      case "/builds/workers/shared":
        return live;
      case "/builds/tokens":
        return ["prod", "test"].map((build_token_uuid) => ({
          build_token_uuid,
        }));
      default:
        throw Error(path);
    }
  };
  const plan = (production = "prod", preview = "test") =>
    planBuilds(request, inventory, builds, ids, production, preview);
  assert.deepEqual((await plan()).blocked, ["AUTH_RESEND_KEY"]);
  bindings.push({ name: "AUTH_RESEND_KEY", type: "secret_text" });
  assert.equal((await plan(null)).ops.length, 0);
  await assert.rejects(() => plan("test"), /different build tokens/);
  await assert.rejects(() => plan("unknown"), /Unknown/);
  const { ops } = await plan();
  assert.equal(ops.length, 1);
  assert.equal(ops[0].method, "POST");
  const create = ops[0].body;
  assert.equal(create.git_repository.branch, "main");
  assert.equal(
    create.production_settings.deploy_command,
    "npm run cf:production",
  );
  assert.equal(create.production_settings.build_token_uuid, "prod");
  assert.equal(create.previews_base_config.build_token_uuid, "test");
  assert.equal(create.previews_enabled, false);
  assert.doesNotMatch(
    JSON.stringify(create),
    /AUTH_SECRET|RESEND|PREVIEW_D1_ID/,
  );
  live = structuredClone(create);
  triggers.push({
    branch_includes: ["main"],
    branch_excludes: [],
    root_directory: "/",
    build_token_uuid: "prod",
  });
  assert.deepEqual(await plan(), { ops: [], blocked: [] });
  live.previews_enabled = true;
  assert.deepEqual(
    (await plan()).ops.map((x) => x.body),
    [{ previews_enabled: false }],
  );
  live.previews_enabled = false;
  live.production_settings.deploy_command = "npx wrangler deploy";
  assert.equal(
    (await plan()).ops[0].body.production_settings.deploy_command,
    "npm run cf:production",
  );
  live.previews_base_config.build_token_uuid = "prod";
  await assert.rejects(() => plan(), /preview build/);
  live.previews_base_config.build_token_uuid = "test";
  bindings.push({ name: "PIXEA_PREVIEW_RESEND_KEY", type: "secret_text" });
  await assert.rejects(() => plan(), /production bindings/);
});
