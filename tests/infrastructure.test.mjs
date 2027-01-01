import { previewAccess, previewRouting } from "../scripts/access.mjs";
import { protectMain } from "../scripts/main.mjs";

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { configurePreviewBase, previewBase } from "../scripts/preview-base.mjs";
import { inspect } from "../scripts/infrastructure.mjs";
import { planBuilds } from "../scripts/builds.mjs";
import { baseConfig, checkBuild, targetConfig } from "../scripts/targets.mjs";
import {
  checkPreviewTarget,
  previewConfig,
  previewName,
} from "../scripts/preview.mjs";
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
  assert.deepEqual(prod.ratelimits, [
    ...config.ratelimits,
    {
      name: "TIMING_LIMIT",
      namespace_id: "1003",
      simple: { limit: 90, period: 60 },
    },
  ]);
  assert.deepEqual(prod.analytics_engine_datasets, [
    { binding: "ORDER_METRICS", dataset: "pixea_orders_production" },
  ]);
  assert.deepEqual(preview.previews.analytics_engine_datasets, [
    { binding: "ORDER_METRICS", dataset: "pixea_orders_preview" },
  ]);
  assert.deepEqual(preview.previews.ratelimits, [
    {
      name: "TIMING_LIMIT",
      namespace_id: "2003",
      simple: { limit: 90, period: 60 },
    },
    {
      name: "ORDER_LIMIT",
      namespace_id: "2002",
      simple: { limit: 5, period: 60 },
    },
  ]);
  assert.equal(prod.name, "pixea-production");
  assert.equal(prod.d1_databases[0].database_id, ids.production);
  assert.equal(prod.r2_buckets[0].jurisdiction, "eu");
  assert.deepEqual(prod.secrets.required, ["AUTH_SECRET", "AUTH_RESEND_KEY"]);
  assert.equal(prod.vars.PIXEA_MCP, "private");
  assert.equal(preview.previews.vars.PIXEA_MCP, undefined);
  assert.equal(prod.vars.AUTH_URL, "https://pixea.sk");
  assert.match(prod.vars.PIXEA_GOOGLE_CLIENT_ID, /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/);
  assert.equal(preview.previews.vars.PIXEA_GOOGLE_CLIENT_ID, undefined);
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
    { ratelimits: [] },
    { analytics_engine_datasets: [] },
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
    { PIXEA_INBOUND_RESEND_KEY: "example" },
    { PIXEA_OTHER_WEBHOOK_SECRET: "example" },
    { PIXEA_RESEND_WEBHOOK_SECRET: "example" },
    { PIXEA_MAIL_ORIGIN: "https://pixea.sk" },
    { PIXEA_SUPPORT_INBOXES: "info@pixea.sk" },
    { PIXEA_REPLY_DOMAIN: "pixea.sk" },
    { PIXEA_FIO_TOKEN: "test" },
    { PACKETA_API_PASSWORD: "test" },
    { PIXEA_FIO_MODE: "match" },
    { PIXEA_INVOICES: "1" },
    { PIXEA_VERTECO_MODE: "1" },
    { PIXEA_VERTECO_CLIENT_ID: "1" },
    { PIXEA_VERTECO_CLIENT_SECRET: "1" },
    { PIXEA_INVOICE_SAMPLE: "1" },
    { OPENAI_API_KEY: "example" },
    { PIXEA_PREVIEW_RESEND_KEY: "example" },
    { PIXEA_PREVIEW_D1_ID: ids.preview },
  ]) {
    assert.throws(() => checkBuild("production", { ...main, ...delta }));
  }
  for (const delta of [
    { WORKERS_CI: "1", WORKERS_CI_BRANCH: "feature/test" },
    { AUTH_SECRET: "example" },
    { AUTH_RESEND_KEY: "example" },
    { PIXEA_INBOUND_RESEND_KEY: "example" },
    { PIXEA_OTHER_WEBHOOK_SECRET: "example" },
    { PIXEA_RESEND_WEBHOOK_SECRET: "example" },
    { PIXEA_MAIL_ORIGIN: "https://pixea.sk" },
    { PIXEA_SUPPORT_INBOXES: "info@pixea.sk" },
    { PIXEA_REPLY_DOMAIN: "pixea.sk" },
    { PIXEA_FIO_TOKEN: "test" },
    { PACKETA_API_PASSWORD: "test" },
    { PIXEA_FIO_MODE: "match" },
    { PIXEA_INVOICES: "1" },
    { PIXEA_VERTECO_MODE: "1" },
    { PIXEA_VERTECO_CLIENT_ID: "1" },
    { PIXEA_VERTECO_CLIENT_SECRET: "1" },
    { PIXEA_INVOICE_SAMPLE: "1" },
    { OPENAI_API_KEY: "example" },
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

test("the retired Worker stays offline while its namesake database remains active", async () => {
  const inventoryRequest = resources();
  const legacy = {
    name: "pixea-preview",
    id: "legacy",
    subdomain: { enabled: false, previews_enabled: false },
  };
  const domains = [];
  const triggers = [];
  const check = () =>
    inspect(async (op) => {
      assert.equal(op.method, "GET");
      if (op.path === "/workers/workers") return [legacy, worker];
      if (op.path === "/workers/domains") return domains;
      if (op.path === "/builds/workers/legacy/triggers") return triggers;
      return inventoryRequest(op);
    }, inventory);
  assert.deepEqual(await check(), { ids, create: [] });
  for (const flag of ["enabled", "previews_enabled"]) {
    legacy.subdomain[flag] = true;
    await assert.rejects(check(), /retired/);
    legacy.subdomain[flag] = false;
  }
  domains.push({ service: legacy.name });
  await assert.rejects(check(), /retired/);
  domains.pop();
  triggers.push({ branch_includes: ["main"] });
  await assert.rejects(check(), /retired/);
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
    { PIXEA_INBOUND_RESEND_KEY: { type: "secret_text" } },
    { PIXEA_OTHER_WEBHOOK_SECRET: { type: "secret_text" } },
    { PIXEA_RESEND_WEBHOOK_SECRET: { type: "secret_text" } },
    { PIXEA_MAIL_ORIGIN: { type: "secret_text" } },
    { PIXEA_MAIL_ORIGIN: { type: "plain_text", text: "https://pixea.sk" } },
    { PIXEA_SUPPORT_INBOXES: { type: "secret_text" } },
    { PIXEA_REPLY_DOMAIN: { type: "secret_text" } },
    { PIXEA_INVOICES: { type: "secret_text" } },
    { PIXEA_VERTECO_MODE: { type: "secret_text" } },
    { PIXEA_VERTECO_CLIENT_ID: { type: "secret_text" } },
    { PIXEA_VERTECO_CLIENT_SECRET: { type: "secret_text" } },
    { PIXEA_INVOICE_SAMPLE: { type: "secret_text" } },
    { PIXEA_PREVIEW_RESEND_KEY: { type: "plain_text" } },
    { OPENAI_API_KEY: { type: "plain_text" } },
    { OPENAI_ORDER_MODEL: { type: "plain_text" } },
    { ORDER_LIMIT: { type: "ratelimit", namespace_id: "1002" } },
    { TIMING_LIMIT: { type: "ratelimit", namespace_id: "1003" } },
    {
      ORDER_METRICS: {
        type: "analytics_engine",
        dataset: "pixea_orders_production",
      },
    },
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
  assert.match(
    create.production_settings.deploy_command,
    /; npm run cf:production$/,
  );
  assert.equal(
    create.production_settings.environment_variables.SKIP_DEPENDENCY_INSTALL
      .value,
    "1",
  );
  assert.equal(create.production_settings.build_token_uuid, "prod");
  assert.equal(create.previews_base_config.build_token_uuid, "test");
  assert.equal(create.previews_enabled, false);
  assert.doesNotMatch(
    JSON.stringify(create),
    /AUTH_SECRET|RESEND|PREVIEW_D1_ID/,
  );
  live = structuredClone(create);
  live.production_settings.path_includes = ["*"];
  live.production_settings.path_excludes = [];
  triggers.push({
    repo_connection: { ...builds.git_repository, repo_connection_uuid: "repo" },
    external_script_id: worker.id,
    trigger_name: worker.id,
    branch_includes: ["main"],
    branch_excludes: [],
    root_directory: "/",
    build_token_uuid: "prod",
  });
  assert.deepEqual(await plan(), { ops: [], blocked: [] });
  triggers[0].repo_connection.repo_id = "other";
  await assert.rejects(plan(), /GitHub connection/);
  triggers[0].repo_connection.repo_id = builds.git_repository.repo_id;
  live.production_settings.path_excludes = ["*"];
  await assert.rejects(plan(), /path filters/);
  live.production_settings.path_excludes = [];
  live.previews_enabled = true;
  assert.deepEqual(
    (await plan()).ops.map((x) => x.body),
    [{ previews_enabled: false }],
  );
  live.previews_enabled = false;
  live.production_settings.deploy_command = "npx wrangler deploy";
  assert.equal(
    (await plan()).ops[0].body.production_settings.deploy_command,
    create.production_settings.deploy_command,
  );
  live.previews_base_config.build_token_uuid = "prod";
  await assert.rejects(() => plan(), /preview build/);
  live.previews_base_config.build_token_uuid = "test";
  bindings.push({ name: "PIXEA_PREVIEW_RESEND_KEY", type: "secret_text" });
  await assert.rejects(() => plan(), /production bindings/);
});

const team = "tester@example.com";
function accessFixture() {
  const state = {
    apps: [],
    providers: [],
    writes: [],
    route: { enabled: false, previews_enabled: false },
  };
  state.request = async ({ method, path, body }) => {
    if (method === "POST") state.writes.push(path);
    switch (path) {
      case "/access/organizations":
        return { auth_domain: "test.cloudflareaccess.com" };
      case "/workers/workers/pixea-production":
        return worker;
      case "/workers/workers/pixea-preview":
        return { name: "pixea-preview", id: "legacy" };
      case "/workers/scripts/pixea-production/subdomain":
        if (method === "POST") state.route = body;
        return state.route;
      case "/access/identity_providers":
        if (method === "GET") return state.providers;
        state.providers.push({ ...body, id: "pin" });
        return state.providers.at(-1);
      case "/access/apps":
        if (method === "GET") return state.apps;
        state.apps.push({ ...body, id: String(state.apps.length) });
        return state.apps.at(-1);
    }
    const match = /^\/access\/apps\/(\d+)(\/policies)?$/.exec(path);
    if (!match) throw Error(path);
    const app = state.apps[match[1]];
    return match[2] ? app.policies : app;
  };
  return state;
}
test("preview protection adopts one PIN provider and scopes separate policies to each Worker", async () => {
  const { request, apps, writes } = accessFixture();
  const plan = await previewRouting(request, worker.name, team);
  assert.equal(plan.access.createPolicy, true);
  await assert.rejects(
    previewRouting(request, worker.name, team, true),
    /Access/,
  );
  await assert.rejects(
    previewAccess(request, worker.name, "*", true),
    /EMAILS/,
  );
  assert.deepEqual(writes, []);
  for (const name of [worker.name, "pixea-preview"]) {
    const checked = await previewAccess(
      request,
      name,
      " Tester@example.com, " + team,
      true,
    );
    assert.equal(checked.approved, 1);
    assert.doesNotMatch(JSON.stringify(checked), /@/);
  }
  assert.deepEqual(
    apps.map((a) => a.destinations),
    [
      [{ type: "preview_worker", worker_id: "shared" }],
      [{ type: "preview_worker", worker_id: "legacy" }],
    ],
  );
  assert.equal(
    (await previewRouting(request, worker.name, team, true)).enabled,
    true,
  );
  assert.equal(
    (await previewRouting(request, worker.name, team, true)).enabled,
    true,
  );
  assert.deepEqual(writes, [
    "/access/identity_providers",
    "/access/apps",
    "/access/apps",
    "/workers/scripts/pixea-production/subdomain",
  ]);
});

test("routing rejects policy drift without repairing or exposing a Worker", async () => {
  for (const change of [
    (a) => (a.destinations[0].worker_id = "other"),
    (a) => (a.destinations[0].type = "worker"),
    (a) => a.allowed_idps.push("other"),
    (a) => (a.policies[0].decision = "bypass"),
    (a) => a.policies.push({ decision: "allow" }),
    (a) => a.policies[0].include.push({ everyone: {} }),
    (a) => (a.policies[0].include[0].email.email = "other@example.com"),
    (a) => (a.options_preflight_bypass = true),
    (a, s) => (s.route.enabled = true),
    (a, s) => s.apps.push({ ...a, name: "overlap" }),
    (a, s) => (s.providers.length = 0),
  ]) {
    const state = accessFixture();
    await previewAccess(state.request, worker.name, team, true);
    state.writes.length = 0;
    change(state.apps[0], state);
    await assert.rejects(
      previewRouting(state.request, worker.name, team, true),
    );
    assert.deepEqual(state.writes, []);
  }
});

test("main protection is additive, checks bypasses and preserves other branch policies", async () => {
  let live;
  let protectedMain = false;
  const api = async (path, body) => {
    if (path === "branches/main")
      return { name: "main", protected: protectedMain };
    if (path === "rulesets?per_page=100") return live ? [live] : [];
    if (path === "rulesets/1") return live;
    assert.equal(path, "rulesets");
    assert.equal(body.enforcement, "active");
    assert.deepEqual(body.conditions.ref_name.include, ["refs/heads/main"]);
    assert.deepEqual(
      body.rules.map((x) => x.type),
      ["deletion", "non_fast_forward", "pull_request"],
    );
    live = { ...structuredClone(body), id: 1, source: "pixea/web" };
    protectedMain = true;
  };
  assert.deepEqual(await protectMain(api), { create: true });
  assert.equal(live, undefined);
  protectedMain = true;
  await assert.rejects(protectMain(api, true), /existing/);
  protectedMain = false;
  assert.deepEqual(await protectMain(api, true), { create: false });
  assert.deepEqual(await protectMain(api, true), { create: false });
  live.bypass_actors.push({ actor_id: 1 });
  await assert.rejects(protectMain(api, true), /bypass/);
});

test("branch uploads check secrets inherited from base and existing deployments", async () => {
  const base = {
    ...previewBase(worker, inventory, ids).add,
    AUTH_SECRET: { type: "secret_text" },
    PIXEA_PREVIEW_RESEND_KEY: { type: "secret_text" },
  };
  const env = { ...base, ASSETS: { type: "assets" } };
  const check = () =>
    checkPreviewTarget(
      async ({ method, path }) => {
        assert.equal(method, "GET");
        if (path.endsWith("/previews?per_page=100&name=branch"))
          return [{ id: "p", name: "branch", deployed_on: "today" }];
        if (path.endsWith("/p/deployments/latest")) return { env };
        return { ...worker, previews_base_config: { env: base } };
      },
      "branch",
      ids.preview,
    );
  await check();
  base.OPENAI_API_KEY = { type: "secret_text" };
  await check();
  env.OPENAI_API_KEY = { type: "secret_text" };
  env.ORDER_LIMIT = { type: "ratelimit", namespace_id: "2002" };
  env.TIMING_LIMIT = { type: "ratelimit", namespace_id: "2003" };
  env.ORDER_METRICS = {
    type: "analytics_engine",
    dataset: "pixea_orders_preview",
  };
  await check();
  env.AUTH_RESEND_KEY = { type: "secret_text" };
  await assert.rejects(check(), /AUTH_RESEND_KEY/);
  delete env.AUTH_RESEND_KEY;
  delete base.PIXEA_PREVIEW_RESEND_KEY;
  await assert.rejects(check(), /Incomplete/);
});
