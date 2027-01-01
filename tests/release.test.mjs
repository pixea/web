import { machinePaths } from "../mcp/paths.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cliClient } from "../scripts/main.mjs";
import { storefrontAccess } from "../scripts/access.mjs";
import { privateStorefront } from "../scripts/storefront.mjs";

test("operator login uses GitHub CLI once and never exports a token", () => {
  const calls = [];
  const gh = cliClient((cmd, args, opts) => {
    assert.equal(cmd, "gh");
    calls.push(args);
    if (args[1] === "status") return { status: 1 };
    if (args[1] === "login") {
      assert.equal(opts.stdio, "inherit");
      assert.ok(args.includes("--web"));
      return { status: 0 };
    }
    assert.ok(args.includes("github.com"));
    assert.ok(args[3].startsWith("repos/pixea/web/"));
    if (args.includes("--paginate"))
      return { status: 0, stdout: '{"id":1}\n{"id":2}\n' };
    assert.deepEqual(JSON.parse(opts.input), { name: "Pixea main" });
    return { status: 0, stdout: "{}" };
  }, true);
  assert.deepEqual(gh("rulesets?per_page=100"), [{ id: 1 }, { id: 2 }]);
  gh("rulesets", { name: "Pixea main" });
  assert.deepEqual(
    calls.map((c) => c[1]),
    ["status", "login", "--hostname", "--hostname"],
  );
  assert.throws(
    () => cliClient(() => ({ status: 1 }), false)("branches/main"),
    /gh auth login/,
  );
  assert.throws(
    () => cliClient(() => ({ status: 1 }), true)("branches/main"),
    /did not complete/,
  );
});

test("storefront promotion checks main, Access and DNS before routing and converges", async () => {
  const sha = "a".repeat(40);
  const productionId = "test-db";
  const release = "00000000-0000-0000-0000-000000000001";
  const emails = "tester@example.org";
  const apps = [
    {
      id: "branch",
      name: "Pixea branch previews",
      type: "self_hosted",
      allowed_idps: ["pin"],
      app_launcher_visible: false,
      session_duration: "24h",
      destinations: [{ type: "preview_worker", worker_id: "w" }],
      policies: [
        { decision: "allow", include: [{ email: { email: emails } }] },
      ],
    },
  ];
  const version = {
    annotations: { "workers/commit_sha": sha },
    resources: {
      bindings: [
        { name: "AUTH_SECRET", type: "secret_text" },
        { name: "AUTH_RESEND_KEY", type: "secret_text" },
        { name: "DB", type: "d1", database_id: productionId },
        {
          name: "PHOTOS",
          type: "r2_bucket",
          bucket_name: "pixea-photos-production",
          jurisdiction: "eu",
        },
        { name: "PIXEA_MCP", type: "plain_text", text: "private" },
        { name: "PIXEA_GOOGLE_CLIENT_ID", type: "plain_text", text: targets.production.googleClientId },
        { name: "AUTH_URL", type: "plain_text", text: "https://pixea.sk" },
        { name: "AUTH_TRUST_HOST", type: "plain_text", text: "true" },
        { name: "PIXEA_ENVIRONMENT", type: "plain_text", text: "production" },
        { name: "IMAGES", type: "images" },
        { name: "ASSETS", type: "assets" },
        { name: "CONTACT_LIMIT", type: "ratelimit", namespace_id: "1001" },
        { name: "ORDER_LIMIT", type: "ratelimit", namespace_id: "1002" },
        { name: "TIMING_LIMIT", type: "ratelimit", namespace_id: "1003" },
        {
          name: "ORDER_METRICS",
          type: "analytics_engine",
          dataset: "pixea_orders_production",
        },
      ],
    },
  };
  const writes = [],
    domains = [],
    dns = [{ type: "MX" }, { type: "TXT" }];
  const zone = async (path) =>
    path.startsWith("/zones?")
      ? [{ id: "zone", name: "pixea.sk", status: "active" }]
      : path.includes("dns_records")
        ? dns
        : [];
  let versions = [{ version_id: "previous", percentage: 100 }];
  const request = async ({ path, body, method }) => {
    if (method !== "GET") writes.push([method, path]);
    if (path === "/workers/domains") {
      if (body) domains.push(body);
      return domains;
    }
    if (path.endsWith("/subdomain"))
      return { enabled: false, previews_enabled: true };
    if (path.endsWith("/deployments")) {
      if (body) versions = body.versions;
      return { deployments: [{ versions }] };
    }
    if (path.endsWith("/versions/" + release)) return version;
    if (path === "/access/organizations")
      return { auth_domain: "team.cloudflareaccess.com" };
    if (path === "/workers/workers/pixea-production")
      return { name: "pixea-production", id: "w" };
    if (path === "/access/identity_providers")
      return [{ type: "onetimepin", id: "pin" }];
    if (path === "/access/apps") {
      if (!body) return apps;
      apps.push({ ...body, id: "apex" });
      return apps.at(-1);
    }
    const app = apps.find((a) => path.split("/")[3] === a.id);
    if (!app) throw Error(path);
    return path.endsWith("/policies") ? app.policies : app;
  };
  const run = (opts = {}) =>
    privateStorefront(request, zone, {
      productionId,
      sha,
      emails,
      release,
      apply: true,
      ...opts,
    });
  await assert.rejects(run(), /storefront Access/);
  assert.deepEqual(writes, []);
  await storefrontAccess(request, emails, true);
  await assert.rejects(run({ sha: "b".repeat(40) }), /main commit/);
  await assert.rejects(run({ productionId: "wrong" }), /bindings/);
  dns.push({ type: "A" });
  await assert.rejects(run(), /DNS/);
  dns.pop();
  assert.deepEqual(await run({ apply: false }), {
    promote: true,
    attach: true,
  });
  await run();
  await run();
  assert.deepEqual(writes, [
    ["POST", "/access/apps"],
    ["POST", "/workers/scripts/pixea-production/deployments"],
    ["PUT", "/workers/domains"],
  ]);
  assert.equal(domains[0].hostname, "pixea.sk");
  assert.equal(domains[0].previews_enabled, false);
  domains[0].previews_enabled = true;
  await run();
  const hook = { path_pattern: "/api/webhooks/resend", behavior: "public" };
  const apex = apps[1].destinations[0];
  apex.overrides = [hook];
  await run();
  const machine = machinePaths.map(path_pattern => ({ path_pattern, behavior:"public" }));
  apex.overrides = [hook,...machine];
  await run();
  for (const bad of [machine.slice(1),[...machine, ...machine],[...machine,{...hook,path_pattern:"/api/connections"}],[...machine,{...hook,path_pattern:"/mcp/*"}]]) {
    apex.overrides = [hook,...bad];
    await assert.rejects(run(), /allowlist/);
  }
  apex.overrides = [hook];
  for (const name of [
    "PIXEA_INVOICES",
    "PIXEA_VERTECO_CLIENT_ID",
    "PIXEA_VERTECO_CLIENT_SECRET",
    "PIXEA_VERTECO_MODE",
    "PIXEA_FIO_TOKEN",
    "PACKETA_API_KEY",
    "PACKETA_API_PASSWORD",
    "PACKETA_SENDER",
    "PACKETA_WEIGHT_KG",
    "PIXEA_RESEND_WEBHOOK_SECRET",
    "PIXEA_MAIL_ORIGIN",
  ]) {
    version.resources.bindings.push({ name, type: "secret_text" });
    await run();
    version.resources.bindings.at(-1).type = "plain_text";
    await assert.rejects(run(), /bindings/);
    version.resources.bindings.pop();
  }
  version.resources.bindings.push({ name: "PIXEA_INVOICE_SAMPLE", type: "secret_text" });
  await assert.rejects(run(), /bindings/);
  version.resources.bindings.pop();
  apps[0].destinations[0].overrides = [hook];
  await assert.rejects(run(), /allowlist/);
  delete apps[0].destinations[0].overrides;
  for (const overrides of [
    [hook, hook],
    [{ ...hook, behavior: "bypass" }],
    ...[
      "/api/*",
      "/api/webhooks/*",
      "/api/order-mail",
      "/api/order-replies",
      "/api/webhooks/resend/",
    ].flatMap((path_pattern) => [
      [{ ...hook, path_pattern }],
      [hook, { ...hook, path_pattern }],
    ]),
  ]) {
    apex.overrides = overrides;
    await assert.rejects(run(), /allowlist/);
  }
  apex.overrides = [hook];
  apps[1].policies[0].decision = "bypass";
  await assert.rejects(run(), /allowlist/);
});

import { spawnSync } from "node:child_process";
import {
  previewTrigger,
  trustedBuilds,
  mainGuard,
  upstreamGuard,
} from "../scripts/triggers.mjs";
import { checkTrustedBuild, checkLogin } from "../scripts/preview.mjs";
import { planBuilds } from "../scripts/builds.mjs";
import config from "../infra/builds.json" with { type: "json" };
import targets from "../infra/cloudflare.json" with { type: "json" };

test("repository push guard rejects forks, stale commits and pull request refs before npm", () => {
  const shell =
    'git() { if test "$1" = rev-parse; then echo "$HEAD_SHA"; else printf "%s\\trefs/heads/%s\\n" "$UPSTREAM" "$WORKERS_CI_BRANCH"; fi; }; ';
  const sha = "a".repeat(40);
  const vars = {
    WORKERS_CI: "1",
    WORKERS_CI_BRANCH: "codex/normal",
    WORKERS_CI_COMMIT_SHA: sha,
    UPSTREAM: sha,
    HEAD_SHA: sha,
  };
  const guard = (overrides, command = upstreamGuard) =>
    spawnSync("sh", ["-c", shell + command + "; echo pass"], {
      env: { ...vars, ...overrides },
      encoding: "utf8",
    }).stdout.trim();
  assert.equal(guard({}), "pass");
  const main = { WORKERS_CI_BRANCH: "main" };
  assert.equal(guard(main, mainGuard), "pass");
  assert.equal(guard({}, mainGuard), "");
  assert.equal(guard({ ...main, UPSTREAM: "b".repeat(40) }, mainGuard), "");
  assert.equal(guard({ ...main, HEAD_SHA: "c".repeat(40) }, mainGuard), "");
  assert.match(upstreamGuard, /https:\/\/github\.com\/pixea\/web\.git/);
  for (const delta of [
    { HEAD_SHA: "c".repeat(40) },
    { UPSTREAM: "b".repeat(40) },
    { UPSTREAM: "" },
    { WORKERS_CI: "0" },
  ])
    assert.equal(guard(delta), "");
  assert.equal(guard(main), "pass");
  assert.equal(guard({ ...main, UPSTREAM: "b".repeat(40) }), "");
  assert.equal(checkTrustedBuild({ ...vars, ...main }), "dev");
  assert.match(
    checkTrustedBuild({ ...vars, WORKERS_CI_BRANCH: "dev" }),
    /^dev-[a-f0-9]{10}$/,
  );
  assert.throws(() =>
    checkTrustedBuild({ ...vars, ...main, PIXEA_PRODUCTION_D1_ID: "bad" }),
  );
  assert.throws(() => checkTrustedBuild({ ...vars, ...main, WORKERS_CI: "0" }));
  for (const branch of [
    "refs/pull/23/head",
    "dependabot/npm",
    "renovate/npm",
    "HEAD",
  ]) {
    assert.equal(guard({ WORKERS_CI_BRANCH: branch }), "");
    assert.throws(() =>
      checkTrustedBuild({ ...vars, WORKERS_CI_BRANCH: branch }),
    );
  }
  assert.throws(() =>
    checkTrustedBuild({ ...vars, PIXEA_PRODUCTION_D1_ID: "bad" }),
  );
});

test("preview must redirect an anonymous visitor to Access", async () => {
  const host = "branch-pixea-production.test.workers.dev";
  const send = (status, location) => async () =>
    new Response(null, { status, headers: { location } });
  const probe = (...args) => checkLogin("https://" + host, send(...args));
  await probe(
    302,
    "https://team.cloudflareaccess.com/cdn-cgi/access/login/" +
      host +
      "?redirect_url=/",
  );
  await checkLogin(
    "https://dev.pixea.sk",
    send(
      302,
      "https://team.cloudflareaccess.com/cdn-cgi/access/login/dev.pixea.sk",
    ),
  );
  for (const url of [
    "https://pixea.sk",
    "https://mail.pixea.sk",
    "https://dev.pixea.sk.example.org",
  ])
    await assert.rejects(
      checkLogin(url, send(302, "/")),
      /existing Pixea preview/,
    );
  await assert.rejects(probe(200, "/"));
  await assert.rejects(
    probe(302, "https://wrong.example.org/cdn-cgi/access/login/" + host),
  );
  await assert.rejects(
    probe(302, "https://team.cloudflareaccess.com/cdn-cgi/access/login/other"),
  );
});

test("main and branch previews share one trigger isolated from production", async () => {
  const worker = { id: "worker", name: targets.worker };
  const repo = config.git_repository;
  const connection = { ...repo, repo_connection_uuid: "repo" };
  const triggers = [];
  const data = {};
  const request = async ({ path, body, method }) => {
    if (path === "/builds/tokens")
      return ["preview", "production"].map((build_token_uuid) => ({
        build_token_uuid,
      }));
    if (path === "/workers/workers/" + worker.name) return worker;
    if (path === "/workers/scripts/" + worker.name + "/settings")
      return {
        bindings: [
          { name: "PIXEA_ENVIRONMENT", text: "production" },
          { name: "DB", database_id: "prod" },
          {
            name: "PHOTOS",
            bucket_name: targets.production.bucket,
            jurisdiction: "eu",
          },
          { name: "AUTH_SECRET", type: "secret_text" },
          { name: "AUTH_RESEND_KEY", type: "secret_text" },
        ],
      };
    if (path === "/builds/workers/worker/triggers") return triggers;
    if (path === "/builds/workers/worker")
      return {
        git_repository: repo,
        previews_base_config: {
          ...triggers[0],
          environment_variables: data.id0,
        },
        production_settings: {
          ...triggers[1],
          environment_variables: data.id1,
        },
        previews_enabled: false,
      };
    if (path === "/builds/triggers") {
      const id = "id" + triggers.length;
      data[id] = {};
      triggers.push({ ...body, trigger_uuid: id, repo_connection: connection });
      return;
    }
    if (path.endsWith("/environment_variables")) {
      const id = path.split("/")[3];
      if (method === "PATCH") data[id] = body;
      return data[id];
    }
    throw Error(path);
  };
  const branch = (apply) =>
    trustedBuilds(request, worker, repo, "test-db", "preview", "repo", apply);
  const prod = (token) =>
    planBuilds(request, targets, config, { production: "prod" }, token);
  assert.equal((await branch(false)).length, 1);
  assert.equal(triggers.length, 0);
  assert.deepEqual(await branch(true), []);
  assert.deepEqual(await branch(false), []);
  assert.deepEqual(triggers[0].branch_excludes, ["HEAD"]);
  assert.deepEqual(triggers[0].branch_includes, ["*"]);
  assert.ok(triggers[0].build_command.startsWith(upstreamGuard + "; npm ci"));
  assert.ok(triggers[0].deploy_command.startsWith(upstreamGuard));
  assert.equal(data.id0.SKIP_DEPENDENCY_INSTALL.value, "1");
  assert.equal(data.id0.PIXEA_PRODUCTION_D1_ID, undefined);
  assert.deepEqual((await prod()).blocked, [
    "dedicated production build token",
  ]);
  await assert.rejects(prod("preview"), /different/);
  const create = (await prod("production")).ops[0];
  assert.deepEqual(create.body.branch_includes, ["main"]);
  await request(create);
  await request((await prod("production")).ops[0]);
  assert.deepEqual(await prod("production"), { ops: [], blocked: [] });
  assert.equal(data.id1.PIXEA_PREVIEW_D1_ID, undefined);
  // A dashboard reconnect creates a main-only trigger named for the Worker.
  const native = triggers[1];
  native.trigger_name = worker.id;
  assert.deepEqual(await prod(), { ops: [], blocked: [] });
  data.id0.PIXEA_PRODUCTION_D1_ID = { value: "bad", is_secret: false };
  await assert.rejects(prod(), /Unexpected preview build variable/);
  delete data.id0.PIXEA_PRODUCTION_D1_ID;
  native.build_token_uuid = "preview";
  await assert.rejects(prod(), /different build tokens/);
  await assert.rejects(branch(true), /production trigger/);
  native.path_excludes = ["*"];
  native.build_command = native.deploy_command = "exit 1";
  assert.deepEqual(await prod(), {
    ops: [],
    blocked: ["dedicated production build token"],
  });
  assert.deepEqual(await branch(false), []);
  native.build_token_uuid = "production";
  const update = (await prod()).ops[0];
  assert.equal(update.method, "PATCH");
  assert.deepEqual(update.body.production_settings.path_excludes, []);
  Object.assign(native, update.body.production_settings);
  assert.deepEqual(await prod(), { ops: [], blocked: [] });
  triggers[0].deploy_command = "npx wrangler deploy";
  await assert.rejects(branch(false), /trigger/);
  await assert.rejects(prod("production"), /trigger/);
  assert.throws(() =>
    previewTrigger(worker, { ...repo, repo_name: "fork" }, "repo", "preview"),
  );
});
