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
if (process.argv.length !== (apply || configure ? 3 : 2))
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
    );
  const { ops, blocked, missingPreviewSecrets } = await changes();
  if (missingPreviewSecrets.length) {
    console.log("Previews Base secrets pending", missingPreviewSecrets);
    process.exitCode = 2;
  }
  if (blocked.length) {
    console.log("Production setup blocked pending", blocked);
    process.exitCode = 2;
  }
  console.log(
    "Build changes",
    ops.map((op) => [
      op.method,
      op.body.previews_enabled === false
        ? "disable automatic preview builds"
        : op.path.endsWith("/environment_variables")
          ? "variables"
          : "trigger",
    ]),
  );
  if (configure) {
    for (const op of ops) await request(op);
    // A created trigger has a server-assigned UUID. Attach its variables next.
    const { ops: extra } = await changes();
    for (const op of extra) {
      if (
        !op.path.endsWith("/environment_variables") &&
        op.body.previews_enabled !== false
      )
        throw new Error("Unexpected trigger drift");
      await request(op);
    }
    if ((await changes()).ops.length)
      throw new Error("Build configuration drift");
  } else if (ops.length) process.exitCode = 2;
}
