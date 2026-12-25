// Reuse the repository connection already authorized for this project.
// A deployment token UUID identifies an existing grant, never a secret value.
export async function planBuilds(
  request,
  targets,
  commands,
  ids,
  productionToken,
) {
  const ops = [];
  const blocked = [];
  const missingPreviewSecrets = [];
  const workers = await request({ method: "GET", path: "/workers/workers" });
  let source;
  for (const env of ["preview", "production"]) {
    const target = targets[env],
      expected = commands[env];
    if (
      !ids[env] ||
      expected.branch_includes.join() !== "main" ||
      expected.branch_excludes.length ||
      (env === "production"
        ? expected.deploy_command !== "npm run cf:production"
        : !/^echo '[a-zA-Z .]+'$/.test(expected.deploy_command))
    ) {
      throw new Error("Review deployment policy for " + env);
    }
    const worker = workers.find((w) => w.name === target.worker);
    if (!worker?.id) throw new Error("Missing Worker " + target.worker);
    const list = await request({
      method: "GET",
      path: "/builds/workers/" + worker.id + "/triggers",
    });
    const trigger = list[0];
    const repo = trigger?.repo_connection;
    if (
      list.length > 1 ||
      (trigger &&
        (repo?.provider_type !== "github" ||
          repo.provider_account_name !== "pixea" ||
          repo.repo_name !== "web" ||
          trigger.root_directory !== "/" ||
          trigger.branch_includes.join() !== "main" ||
          trigger.branch_excludes.length))
    )
      throw new Error("Review existing triggers for " + env);
    // Branch builds have a different switch from the main branch trigger.
    // Only reviewed deployments may receive Previews Base secrets.
    if (trigger) {
      const path = "/builds/workers/" + worker.id;
      const settings = await request({ method: "GET", path });
      if (typeof settings.previews_enabled !== "boolean")
        throw new Error("Cannot verify automatic preview builds for " + env);
      if (settings.previews_enabled)
        ops.push({ method: "PATCH", path, body: { previews_enabled: false } });
    }
    if (env === "preview") {
      if (!trigger?.build_token_uuid || !repo?.repo_connection_uuid)
        throw new Error("Connect pixea/web to the preview project first");
      source = trigger;
      const preview = await request({
        method: "GET",
        path: "/workers/workers/" + worker.id,
      });
      const base = preview.previews_base_config?.env ?? {};
      if (base.AUTH_RESEND_KEY)
        throw new Error("Remove production mail binding from Previews Base");
      for (const name of ["AUTH_SECRET", "PIXEA_PREVIEW_RESEND_KEY"]) {
        if (base[name] && base[name].type !== "secret_text")
          throw new Error("Use a runtime secret for " + name);
        if (!base[name]) missingPreviewSecrets.push(name);
      }
    }
    if (env === "production") {
      const secrets = await request({
        method: "GET",
        path: "/workers/scripts/" + target.worker + "/secrets",
      });
      if (secrets.some((s) => s.name === "PIXEA_PREVIEW_RESEND_KEY"))
        throw new Error("Remove preview mail binding from production");
      for (const name of ["AUTH_SECRET", "AUTH_RESEND_KEY"]) {
        if (!secrets.some((s) => s.name === name && s.type === "secret_text"))
          blocked.push(name);
      }
      if (trigger && trigger.build_token_uuid === source.build_token_uuid)
        throw new Error("Shared build token");
      if (blocked.length) continue;
    }
    if (!trigger) {
      if (!productionToken || productionToken === source.build_token_uuid) {
        blocked.push("dedicated production build token");
        continue;
      }
      ops.push({
        method: "POST",
        path: "/builds/triggers",
        body: {
          external_script_id: worker.id,
          build_token_uuid: productionToken,
          repo_connection_uuid: source.repo_connection.repo_connection_uuid,
          trigger_name: "Pixea production",
          root_directory: "/",
          path_includes: ["*"],
          path_excludes: [],
          ...expected,
        },
      });
      continue;
    }
    const path = "/builds/triggers/" + trigger.trigger_uuid;
    const variables = await request({
      method: "GET",
      path: path + "/environment_variables",
    });
    const key = "PIXEA_" + env.toUpperCase() + "_D1_ID";
    const desired = { NODE_VERSION: "24", [key]: ids[env] };
    if (Object.keys(variables).some((k) => !(k in desired)))
      throw new Error("Review unexpected build variables for " + env);
    const changes = {};
    for (const [k, v] of Object.entries(desired)) {
      if (variables[k]?.value !== v)
        changes[k] = { value: v, is_secret: false };
    }
    if (Object.keys(changes).length)
      ops.push({
        method: "PATCH",
        path: path + "/environment_variables",
        body: changes,
      });
    if (
      trigger.deploy_command !== expected.deploy_command ||
      trigger.build_command !== expected.build_command
    ) {
      ops.push({ method: "PATCH", path, body: expected });
    }
  }
  return { ops, blocked, missingPreviewSecrets };
}
