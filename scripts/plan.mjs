import { configurePreviewBase } from "./preview-base.mjs";
import { databaseID } from "./targets.mjs";
import { planBuilds } from "./builds.mjs";
import builds from "../infra/builds.json" with { type: "json" };
import { inspect } from "./infrastructure.mjs";
import targets from "../infra/cloudflare.json" with { type: "json" };

import { trustedBuilds } from "./triggers.mjs";
import { protectMain } from "./main.mjs";
import { request } from "./cloudflare.mjs";
import { previewAccess, previewRouting, storefrontAccess } from "./access.mjs";
const emails = process.env.PIXEA_PREVIEW_EMAILS;
const setupAccess = process.argv[2] === "--configure-access";
const setupRouting = process.argv[2] === "--enable-preview-urls";
const apply = process.argv[2] === "--create-production";
const configure = process.argv[2] === "--configure-builds";
const trusted = process.argv[2] === "--configure-trusted";
const setupBase = process.argv[2] === "--configure-preview-base";
if (
  process.argv.length !==
  (apply || configure || setupBase || setupAccess || setupRouting || trusted
    ? 3
    : 2)
)
  throw new Error("Unexpected arguments");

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
  if (setupAccess) await previewAccess(request, targets.worker, emails, true);
  if (emails) {
    const workers = await request({ method: "GET", path: "/workers/workers" });
    if (workers.some((w) => w.name === "pixea-preview")) {
      const legacy = await previewAccess(
        request,
        "pixea-preview",
        emails,
        setupAccess,
      );
      console.log("Legacy preview Access", legacy);
      if (!legacy.verified) process.exitCode = 2;
    }
  }
  const connect =
    configure &&
    ops.some(
      (op) => op.body.previews_enabled !== false || op.body.production_settings,
    );
  if (
    setupRouting &&
    (missing.length ||
      ops.some(
        (op) => op.method === "PATCH" && op.body.previews_enabled === false,
      ))
  )
    throw new Error(
      "Finish preview setup and disable automatic builds before routing",
    );
  if (emails || setupRouting || connect || trusted) {
    const { access, enabled } = await previewRouting(
      request,
      targets.worker,
      emails,
      setupRouting,
    );
    console.log("Preview Access", access, "Preview URLs enabled", enabled);
    if (!enabled) process.exitCode = 2;
    if (
      (connect || trusted) &&
      (!enabled || !access.verified || missing.length)
    )
      throw new Error("Verify protected previews before connecting main");
  } else {
    console.log(
      "Preview Access pending verification with PIXEA_PREVIEW_EMAILS",
    );
    process.exitCode = 2;
  }
  const parent = await request({
    method: "GET",
    path: "/workers/workers/" + targets.worker,
  });
  const registered = await request({
    method: "GET",
    path: "/builds/workers/" + parent.id + "/triggers",
  });
  const existing = registered.find(
    (t) => t.trigger_name === "Pixea trusted previews",
  );
  if (existing || trusted || process.env.PIXEA_REPO_CONNECTION_UUID) {
    if (
      trusted &&
      ops.some(
        (op) => op.method === "PATCH" && op.body.previews_enabled === false,
      )
    )
      throw new Error(
        "Disable automatic previews before configuring trusted pushes",
      );
    const pending = await trustedBuilds(
      request,
      parent,
      builds.git_repository,
      plan.ids.preview,
      process.env.PIXEA_PREVIEW_BUILD_TOKEN_UUID ?? existing?.build_token_uuid,
      process.env.PIXEA_REPO_CONNECTION_UUID ??
        existing?.repo_connection?.repo_connection_uuid ??
        registered[0]?.repo_connection?.repo_connection_uuid,
      trusted,
    );
    console.log("Trusted pushes", pending);
    if (pending.length) process.exitCode = 2;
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
  if (connect && !(await storefrontAccess(request, emails)).verified)
    throw new Error("Verify private storefront Access before connecting main");
  if (connect && (await protectMain()).create)
    throw new Error("Protect main before configuring production builds");
  if (configure) {
    for (const op of ops) await request(op);
    const next = await changes();
    if (
      connect &&
      ops.some((op) => op.path === "/builds/triggers") &&
      next.ops.length === 1 &&
      next.ops[0].path.endsWith("/environment_variables")
    )
      await request(next.ops[0]);
    if ((await changes()).ops.length)
      throw new Error("Build configuration drift");
  } else if (ops.length) process.exitCode = 2;
}
