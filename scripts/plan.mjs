import { configurePreviewBase } from "./preview-base.mjs";
import { databaseID } from "./targets.mjs";
import { planBuilds } from "./builds.mjs";
import builds from "../infra/builds.json" with { type: "json" };
import { inspect } from "./infrastructure.mjs";
import targets from "../infra/cloudflare.json" with { type: "json" };

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } =
  process.env;
if (!/^[a-f0-9]{32}$/.test(account ?? "") || !token)
  throw new Error("Choose an account and scoped Cloudflare token");
const apply = process.argv[2] === "--create-production";
const configure = process.argv[2] === "--configure-builds";
const setupBase = process.argv[2] === "--configure-preview-base";
if (process.argv.length !== (apply || configure || setupBase ? 3 : 2))
  throw new Error("Unexpected arguments");

async function request({ method, path, body, headers }) {
  const res = await fetch(
    "https://api.cloudflare.com/client/v4/accounts/" + account + path,
    {
      method,
      redirect: "error",
      body: body && JSON.stringify(body),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...headers,
      },
    },
  );
  const reply = await res.json();
  if (!res.ok || !reply.success)
    throw new Error(method + " " + path + " failed (" + res.status + ")");
  if (
    reply.result_info?.total_pages > 1 ||
    reply.result_info?.is_truncated ||
    reply.result_info?.cursor ||
    reply.result?.truncated
  ) {
    throw new Error("Incomplete inventory for " + path);
  }
  return reply.result;
}

const plan = await inspect(request, targets);
for (const [env, id] of Object.entries(plan.ids)) databaseID(env, id);
console.log(
  "Resources to create",
  plan.create.map((x) => x.body.name),
);
if (apply) {
  for (const op of plan.create) await request(op);
  const check = await inspect(request, targets);
  if (check.create.length)
    throw new Error("Recheck inventory before continuing");
} else if (plan.create.length) {
  process.exitCode = 2;
} else {
  const changes = () =>
    planBuilds(
      request,
      targets,
      builds,
      plan.ids,
      process.env.PIXEA_PRODUCTION_BUILD_TOKEN_UUID,
      process.env.PIXEA_PREVIEW_BUILD_TOKEN_UUID,
    );
  const { ops, blocked } = await changes();
  if (
    setupBase &&
    ops.some(
      (op) => op.body.previews_enabled === false && op.method === "PATCH",
    )
  )
    throw new Error(
      "Disable automatic branch builds before configuring Previews Base",
    );
  const base = await configurePreviewBase(
    request,
    targets,
    plan.ids,
    setupBase,
  );
  const missing = Object.keys(base.add);
  if (base.generateAuth) missing.push("AUTH_SECRET");
  if (base.missingMailKey) missing.push("PIXEA_PREVIEW_RESEND_KEY");
  if (missing.length) {
    console.log("Previews Base pending", missing);
    process.exitCode = 2;
  }
  if (blocked.length) {
    console.log("Production setup pending", blocked);
    process.exitCode = 2;
  }
  console.log(
    "Build changes",
    ops.map((op) =>
      op.method === "POST"
        ? "connect main"
        : op.body.previews_enabled === false
          ? "disable automatic previews"
          : "update main settings",
    ),
  );
  if (configure) {
    for (const op of ops) await request(op);
    if ((await changes()).ops.length)
      throw new Error("Build configuration drift");
  } else if (ops.length) process.exitCode = 2;
}
