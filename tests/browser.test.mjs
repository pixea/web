import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import targets from "../infra/cloudflare.json" with { type: "json" };
import { runPreview } from "../browser/cloudflare.mjs";

const sha = "a".repeat(40);
const args = {
  accountId: "b".repeat(32),
  name: "test-0123456789",
  sha,
  suite: "smoke",
  dbFingerprint: createHash("sha256").update("test-db").digest("hex"),
};

function harness(change = () => {}) {
  const calls = [];
  const app = {
    id: "app",
    name: "Pixea branch previews",
    destinations: [{ type: "preview_worker", worker_id: "worker" }],
    policies: [{ decision: "allow", name: "Approved Pixea testers" }],
  };
  const deployment = {
    annotations: {
      "workers/repository_url": "https://github.com/pixea/web",
      "workers/tag": "aaaaaaa",
    },
    urls: [
      "https://abcdef01.pixea.sk",
      "https://abcdef01-pixea-production.duras.workers.dev",
    ],
    env: {
      DB: { database_id: "test-db" },
      PHOTOS: { bucket_name: "pixea-photos-preview" },
      PIXEA_ENVIRONMENT: { text: "preview" },
      PIXEA_PREVIEW_RESEND_KEY: { type: "secret_text" },
    },
  };
  change(app, deployment);
  const api = async ({ path, method, body, query }) => {
    path = path.slice(("/accounts/" + args.accountId).length);
    calls.push({ path, method, body, query });
    const result = {
      "/access/apps": [app],
      "/access/apps/app": app,
      "/workers/workers/pixea-production": {
        id: "worker",
        name: "pixea-production",
      },
      "/workers/workers/pixea-production/previews": [
        { id: "p", name: args.name, deployed_on: true },
      ],
      "/workers/workers/pixea-production/previews/p/deployments/latest":
        deployment,
      "/access/service_tokens": {
        name: "test",
        id: "tmp",
        client_id: "test-id",
        client_secret: "test-value",
      },
      "/access/apps/app/policies": { id: "policy" },
      "/d1/database/test-db/query": [{ success: true }],
      "/r2/buckets/pixea-photos-preview/objects": [],
      "/browser-rendering/script": { ok: true },
    }[path];
    if (method !== "DELETE" && !result) throw Error(path);
    return { success: true, result };
  };
  return { api, calls };
}

test("refuse storefront, stale deployment, other accounts, storage drift and other policy before writing", async () => {
  for (const change of [
    (app) => (app.destinations[0].type = "public"),
    (app) => app.policies.push({ decision: "allow" }),
    (_, d) => (d.annotations["workers/tag"] = "bbbbbbb"),
    (_, d) => (d.urls = ["https://pixea.sk"]),
    (_, d) =>
      (d.urls = ["https://abcdef01-pixea-production.other.workers.dev"]),
    (_, d) => (d.env.DB.database_id = "other"),
    (_, d) => (d.env.PHOTOS.bucket_name = "pixea-photos-production"),
    (_, d) => (d.env.AUTH_RESEND_KEY = {}),
    (_, d) => (d.env.PIXEA_ENVIRONMENT.text = "production"),
  ]) {
    const { api, calls } = harness(change);
    await assert.rejects(
      runPreview(api, () => {}, args),
      /review/i,
    );
    assert.ok(calls.every((c) => c.method === "GET"));
  }
});

test("revoke only the run's token and policy and remove all test accounts and profiles on browser failure", async () => {
  const { api, calls } = harness();
  await assert.rejects(
    runPreview(
      async (op) => {
        if (op.path.endsWith("/script")) throw Error("browser down");
        return api(op);
      },
      () => {},
      { ...args, suite: "roles" },
    ),
    /browser down/,
  );
  assert.deepEqual(
    calls.filter((c) => c.method === "DELETE").map((c) => c.path),
    ["/access/apps/app/policies/policy", "/access/service_tokens/tmp"],
  );
  assert.deepEqual(
    calls.find((c) => c.path.endsWith("/policies")).body.include,
    [{ service_token: { token_id: "tmp" } }],
  );
  const queries = calls
    .filter((c) => c.path.endsWith("/query"))
    .map((c) => c.body);
  const created = queries.filter((q) => q.sql.startsWith("INSERT INTO user"));
  assert.deepEqual(
    created.map((q) => JSON.parse(q.params[3])),
    [
      ["customer"],
      ["customer", "admin"],
      ["customer", "photographer"],
      ["customer", "photographer", "admin"],
    ],
  );
  assert.deepEqual(
    queries
      .filter((q) => q.sql.startsWith("DELETE FROM photographer"))
      .map((q) => q.params),
    created.slice(2).map((q) => q.params.slice(0, 2)),
  );
  assert.deepEqual(
    queries
      .filter((q) => q.sql.startsWith("DELETE FROM user"))
      .map((q) => q.params),
    created.map((q) => q.params.slice(0, 2)),
  );
});

test("order tests require the preview key and preview rate limit before creating fixtures", async () => {
  for (const namespace of [undefined, "1002", "2002"]) {
    const { api, calls } = harness((_, { env }) => {
      if (namespace) env.OPENAI_API_KEY = { type: "secret_text" };
      env.ORDER_LIMIT = {
        type: "ratelimit",
        namespace_id: namespace ?? "2002",
      };
    });
    const run = runPreview(api, () => {}, { ...args, suite: "order" });
    if (namespace === "2002") {
      assert.equal((await run).ok, true);
      assert.equal(calls.filter((c) => c.query?.prefix).length, 2);
    } else {
      await assert.rejects(run, /bindings/);
      assert.ok(calls.every((c) => c.method === "GET"));
    }
  }
});

test("a failed policy creation still revokes the token", async () => {
  const { api, calls } = harness();
  await assert.rejects(
    runPreview(
      async (op) => {
        if (op.path.endsWith("/policies")) throw Error("policy denied");
        return api(op);
      },
      () => {},
      args,
    ),
    /policy denied/,
  );
  assert.equal(calls.at(-1).path, "/access/service_tokens/tmp");
  assert.equal(calls.at(-1).method, "DELETE");
});

test("never delete outside the synthetic guest photo prefix", async () => {
  const { api, calls } = harness();
  await assert.rejects(
    runPreview(
      async (op) => {
        const reply = await api(op);
        if (op.query?.prefix?.startsWith("original/"))
          reply.result = [{ key: "original/unrelated" }];
        return reply;
      },
      () => {},
      { ...args, suite: "upload" },
    ),
    /cleanup/,
  );
  const [created, removed] = calls.filter((c) => c.path.endsWith("/query"));
  const [cookie, content] = created.body.params;
  const { id } = JSON.parse(content);
  assert.notEqual(cookie, id);
  assert.deepEqual(removed.body.params, [cookie]);
  const digest = createHash("sha256")
    .update("guest/" + id)
    .digest("hex");
  assert.deepEqual(
    calls.filter((c) => c.query?.prefix).map((c) => c.query.prefix),
    ["original/" + digest + "/", "thumbnail/" + digest + "/"],
  );
  assert.ok(
    !calls.some((c) => c.method === "DELETE" && c.path.includes("buckets")),
  );
});

test("connector plan is self contained and free of operator credentials", async () => {
  const cli = (branch) =>
    execFileSync(
      process.execPath,
      ["browser/cli.mjs", "connector", "smoke", branch, sha],
      {
        encoding: "utf8",
        stdio: "pipe",
        env: {
          ...process.env,
          CLOUDFLARE_ACCOUNT_ID: args.accountId,
          CLOUDFLARE_API_TOKEN: "private-test-key",
        },
      },
    );
  for (const branch of [
    "production",
    "dependabot/example",
    "refs/pull/42/head",
  ])
    assert.throws(() => cli(branch));
  assert.ok(cli("main").includes('"name":"dev"'));
  assert.ok(cli("dev").includes('"name":"dev-'));
  const code = cli("test");
  assert.ok(!code.includes("private-test-key"));
  const { api } = harness();
  const run = Function(
    "cloudflare",
    "return (" +
      code.replace(targets.preview.databaseFingerprint, args.dbFingerprint) +
      ")",
  )({
    request: async (op) => {
      const reply = await api(op);
      if (op.path.endsWith("/previews"))
        reply.result[0].name = "test-9f86d08188";
      return reply;
    },
  });
  assert.equal((await run()).ok, true);
});

test("six-photo measurements use only the disposable cart and clean both file prefixes", async () => {
  const { api, calls } = harness();
  const result = await runPreview(api, () => {}, { ...args, suite: "batch" });
  assert.ok(result.ok);
  const prefixes = calls
    .filter((op) => op.query?.prefix)
    .map((op) => op.query.prefix);
  assert.equal(prefixes.length, 2);
  assert.deepEqual(
    prefixes.map((path) => path.split("/")[0]),
    ["original", "thumbnail"],
  );
  assert.match(prefixes[0], /^original\/[a-f0-9]{64}\/$/);
  assert.equal(prefixes[0].split("/")[1], prefixes[1].split("/")[1]);
});
