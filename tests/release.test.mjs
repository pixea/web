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
        { name: "AUTH_URL", type: "plain_text", text: "https://pixea.sk" },
        { name: "AUTH_TRUST_HOST", type: "plain_text", text: "true" },
        { name: "PIXEA_ENVIRONMENT", type: "plain_text", text: "production" },
        { name: "IMAGES", type: "images" },
        { name: "ASSETS", type: "assets" },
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
  apps[1].policies[0].decision = "bypass";
  await assert.rejects(run(), /allowlist/);
});
