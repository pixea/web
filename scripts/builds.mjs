import {
  checkConnection,
  previewTrigger,
  verifyTrigger,
  planVariables,
} from "./triggers.mjs";
export async function planBuilds(
  request,
  targets,
  config,
  ids,
  productionToken,
  previewToken,
) {
  const ops = [];
  const blocked = [];
  const get = (path) => request({ method: "GET", path });
  const repo = config.git_repository;
  const production = config.production_settings;
  if (
    targets.worker !== "pixea-production" ||
    !ids.production ||
    repo.provider_type !== "github" ||
    repo.provider_account_name !== "pixea" ||
    repo.repo_name !== "web" ||
    repo.branch !== "main" ||
    production.root_directory !== "/" ||
    production.deploy_command !== "npm run cf:production" ||
    config.previews_enabled !== false
  )
    throw new Error("Review Pixea deployment policy");

  const worker = await get("/workers/workers/" + targets.worker);
  if (!worker.id || worker.name !== targets.worker)
    throw new Error("Missing Worker");
  const path = "/builds/workers/" + worker.id;
  const triggers = await get(path + "/triggers");
  const trusted = triggers.find(
    (t) => t.trigger_name === "Pixea trusted previews",
  );
  const [trigger] = triggers.filter((t) => t !== trusted);
  let connection;
  if (trusted) {
    connection = checkConnection(trusted.repo_connection, repo);
    previewToken ??= trusted.build_token_uuid;
    verifyTrigger(
      trusted,
      previewTrigger(worker, repo, connection, previewToken),
      repo,
    );
    if (trigger?.build_token_uuid === previewToken)
      throw new Error("Use different build tokens");
  }
  if (
    triggers.length > (trusted ? 2 : 1) ||
    (trigger &&
      (trigger.branch_includes?.join() !== "main" ||
        trigger.branch_excludes?.length !== 0 ||
        trigger.root_directory !== "/" ||
        !trigger.build_token_uuid))
  )
    throw new Error("Review unexpected Worker triggers");

  const bindings = (
    await get("/workers/scripts/" + targets.worker + "/settings")
  ).bindings;
  const byName = (name) => bindings.find((b) => b.name === name);
  if (
    byName("PIXEA_PREVIEW_RESEND_KEY") ||
    byName("PIXEA_ENVIRONMENT")?.text !== "production" ||
    (byName("DB")?.database_id ?? byName("DB")?.id) !== ids.production ||
    byName("PHOTOS")?.bucket_name !== targets.production.bucket ||
    byName("PHOTOS")?.jurisdiction !== "eu"
  )
    throw new Error("Review production bindings before configuring builds");
  for (const name of ["AUTH_SECRET", "AUTH_RESEND_KEY"]) {
    if (byName(name)?.type !== "secret_text") blocked.push(name);
  }
  const variables = {
    NODE_VERSION: { value: "24", is_secret: false },
    PIXEA_PRODUCTION_D1_ID: { value: ids.production, is_secret: false },
  };

  // Direct filtered triggers are independent of the all-branches native switch.
  // Never connect a second preview mechanism or use the preview token for main.
  if (trusted) {
    if (!productionToken && !trigger)
      blocked.push("dedicated production build token");
    if (productionToken && productionToken === previewToken)
      throw new Error("Use different build tokens");
    if (blocked.length) return { ops, blocked };
    const token = productionToken ?? trigger.build_token_uuid;
    if (
      !(await get("/builds/tokens")).some((t) => t.build_token_uuid === token)
    )
      throw new Error("Unknown Workers Builds token");
    const expected = {
      external_script_id: worker.id,
      repo_connection_uuid: connection,
      build_token_uuid: token,
      trigger_name: "Pixea production",
      branch_includes: ["main"],
      branch_excludes: [],
      path_includes: ["*"],
      path_excludes: [],
      ...production,
    };
    if (!trigger)
      ops.push({ method: "POST", path: "/builds/triggers", body: expected });
    else {
      verifyTrigger(trigger, expected, repo);
      ops.push(...(await planVariables(request, trigger, variables)));
    }
    return { ops, blocked };
  }

  if (!trigger) {
    if (!productionToken) blocked.push("dedicated production build token");
    if (!previewToken) blocked.push("preview build token");
    if (productionToken && productionToken === previewToken)
      throw new Error("Use different build tokens");
    if (blocked.length) return { ops, blocked };
    const tokens = await get("/builds/tokens");
    for (const id of [productionToken, previewToken])
      if (!tokens.some((t) => t.build_token_uuid === id))
        throw new Error("Unknown Workers Builds token");
    // Cloudflare requires a preview build template even when disabled.
    // Keep that template inert and do not supply any app credentials.
    ops.push({
      method: "POST",
      path: "/builds/workers",
      body: {
        script_tag: worker.id,
        git_repository: repo,
        production_settings: {
          ...production,
          build_token_uuid: productionToken,
          environment_variables: variables,
        },
        previews_enabled: false,
        previews_base_config: {
          build_command: "exit 1",
          deploy_command: "npx wrangler preview",
          build_token_uuid: previewToken,
        },
      },
    });
    return { ops, blocked };
  }

  const live = await get(path);
  if (
    Object.entries(repo).some(([k, v]) => live.git_repository?.[k] !== v) ||
    typeof live.previews_enabled !== "boolean" ||
    (productionToken && productionToken !== trigger.build_token_uuid)
  )
    throw new Error("Review Worker build connection");
  if (live.previews_enabled)
    ops.push({ method: "PATCH", path, body: { previews_enabled: false } });
  const preview = live.previews_base_config;
  if (
    preview &&
    (preview.build_token_uuid === trigger.build_token_uuid ||
      Object.keys(preview.environment_variables ?? {}).length)
  )
    throw new Error("Review preview build credentials and variables");
  const current = live.production_settings;
  const env = current.environment_variables ?? {};
  if (
    Object.keys(env).some(
      (key) => !Object.hasOwn(variables, key) || env[key].is_secret,
    )
  )
    throw new Error("Unexpected production build variable");
  const changed =
    Object.entries(production).some(([k, v]) => current[k] !== v) ||
    Object.entries(variables).some(([k, v]) => env[k]?.value !== v.value);
  if (changed && !blocked.length)
    ops.push({
      method: "PATCH",
      path,
      body: {
        production_settings: {
          ...production,
          environment_variables: variables,
        },
      },
    });
  return { ops, blocked };
}
