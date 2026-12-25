import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
const workers = Object.entries(inventory).map(([id, t]) => ({
  name: t.worker,
  id,
}));

test("production and branch builds use distinct DB, R2, hosts and secret policy", () => {
  const prod = targetConfig(config, "production", ids.production, inventory);
  const preview = targetConfig(config, "preview", ids.preview, inventory);
  assert.equal(prod.name, "pixea-production");
  assert.equal(prod.d1_databases[0].database_id, ids.production);
  assert.equal(prod.r2_buckets[0].jurisdiction, "eu");
  assert.deepEqual(prod.secrets.required, ["AUTH_SECRET", "AUTH_RESEND_KEY"]);
  assert.equal(prod.vars.AUTH_URL, "https://pixea.sk");
  assert.equal(preview.name, "pixea-preview");
  assert.equal(preview.previews.d1_databases[0].database_id, ids.preview);
  assert.equal(
    preview.previews.r2_buckets[0].bucket_name,
    "pixea-photos-preview",
  );
  assert.equal(preview.previews.images.binding, "IMAGES");
  assert.equal(preview.previews.vars.PIXEA_ENVIRONMENT, "preview");
  assert.doesNotMatch(
    JSON.stringify(preview),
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
    { name: "pixea-production" },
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
    ([env]) => full || env === "preview",
  );
  return async ({ method, path, headers }) => {
    assert.equal(method, "GET");
    if (path === "/workers/workers")
      return workers.filter((w) => full || w.id === "preview");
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

test("no production trigger before runtime secrets and a separate build token", async () => {
  const secrets = [{ type: "secret_text", name: "AUTH_SECRET" }];
  const base = { AUTH_SECRET: { type: "secret_text" } };
  let autoBuild = false;
  const request = async ({ path, method }) => {
    assert.equal(method, "GET");
    if (path === "/workers/workers") return workers;
    if (path === "/workers/workers/preview")
      return { previews_base_config: { env: base } };
    if (path === "/builds/workers/preview")
      return { previews_enabled: autoBuild };
    if (path.endsWith("/secrets")) return secrets;
    if (path.endsWith("/environment_variables")) return {};
    if (path.includes("/production/")) return [];
    return [
      {
        ...builds.preview,
        deploy_command: "npx wrangler deploy",
        trigger_uuid: "test",
        build_token_uuid: "preview",
        root_directory: "/",
        repo_connection: {
          provider_type: "github",
          provider_account_name: "pixea",
          repo_name: "web",
          repo_connection_uuid: "connection",
        },
      },
    ];
  };
  const initial = await planBuilds(request, inventory, builds, ids, "prod");
  assert.deepEqual(initial.blocked, ["AUTH_RESEND_KEY"]);
  assert.deepEqual(initial.missingPreviewSecrets, ["PIXEA_PREVIEW_RESEND_KEY"]);
  assert.ok(
    initial.ops.every(
      (op) =>
        op.method === "PATCH" && op.path.startsWith("/builds/triggers/test"),
    ),
  );
  secrets.push({ type: "secret_text", name: "AUTH_RESEND_KEY" });
  for (const token of ["preview", undefined]) {
    const result = await planBuilds(request, inventory, builds, ids, token);
    assert.ok(result.blocked.length);
    assert.ok(result.ops.every((op) => op.method !== "POST"));
  }
  const ready = await planBuilds(request, inventory, builds, ids, "prod");
  const create = ready.ops.find((op) => op.method === "POST").body;
  assert.deepEqual(create.branch_includes, ["main"]);
  assert.equal(create.build_token_uuid, "prod");
  assert.equal(create.deploy_command, "npm run cf:production");
  assert.doesNotMatch(JSON.stringify(create), /AUTH_SECRET|AUTH_RESEND_KEY/);

  base.PIXEA_PREVIEW_RESEND_KEY = { type: "secret_text" };
  autoBuild = true;
  const preview = await planBuilds(request, inventory, builds, ids);
  assert.deepEqual(preview.missingPreviewSecrets, []);
  assert.deepEqual(
    preview.ops.find((op) => op.path === "/builds/workers/preview"),
    {
      method: "PATCH",
      path: "/builds/workers/preview",
      body: { previews_enabled: false },
    },
  );
  const inspectBuilds = () => planBuilds(request, inventory, builds, ids);
  autoBuild = undefined;
  await assert.rejects(inspectBuilds, /Cannot verify/);
  autoBuild = false;
  base.PIXEA_PREVIEW_RESEND_KEY.type = "plain_text";
  await assert.rejects(inspectBuilds, /runtime secret/);
  base.PIXEA_PREVIEW_RESEND_KEY.type = "secret_text";
  base.AUTH_RESEND_KEY = { type: "secret_text" };
  await assert.rejects(inspectBuilds, /production mail binding/);
  delete base.AUTH_RESEND_KEY;
  secrets.push({ type: "secret_text", name: "PIXEA_PREVIEW_RESEND_KEY" });
  await assert.rejects(inspectBuilds, /preview mail binding/);
});
