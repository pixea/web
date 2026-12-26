// This command is stored on the trigger outside the checkout. Verify the SHA
// against the canonical repository branch before running project commands.
const verifyCommit = [
  'test "$WORKERS_CI" = 1',
  'test "$(git rev-parse HEAD)" = "$WORKERS_CI_COMMIT_SHA"',
  'test "$(git ls-remote --exit-code --refs https://github.com/pixea/web.git "refs/heads/$WORKERS_CI_BRANCH")" = "$(printf "%s\\trefs/heads/%s" "$WORKERS_CI_COMMIT_SHA" "$WORKERS_CI_BRANCH")"',
].join("; ");
export const upstreamGuard =
  'set -eu; case "$WORKERS_CI_BRANCH" in ""|main|HEAD|dependabot/*|renovate/*|refs/*) exit 1 ;; esac; ' +
  verifyCommit;
export const mainGuard =
  'set -eu; test "$WORKERS_CI_BRANCH" = main; ' + verifyCommit;

// An inert dashboard connection can reserve the repository while the operator
// provisions a dedicated token. Never share credentials with an active build.
export function pausedMain(trigger) {
  return (
    trigger?.path_excludes?.join() === "*" &&
    trigger.build_command === "exit 1" &&
    trigger.deploy_command === "exit 1"
  );
}
export function checkConnection(connection, repo) {
  if (
    !connection?.repo_connection_uuid ||
    connection.deleted_on ||
    [
      "repo_id",
      "repo_name",
      "provider_type",
      "provider_account_id",
      "provider_account_name",
    ].some((k) => connection[k] !== repo[k])
  )
    throw new Error("Review Pixea GitHub connection");
  return connection.repo_connection_uuid;
}

export function previewTrigger(worker, repo, connectionId, token) {
  if (
    worker.name !== "pixea-production" ||
    !worker.id ||
    repo.provider_account_name !== "pixea" ||
    repo.repo_name !== "web" ||
    repo.repo_id !== "274494272" ||
    repo.branch !== "main" ||
    !token ||
    !connectionId
  )
    throw new Error("Unknown preview build target");
  return {
    external_script_id: worker.id,
    repo_connection_uuid: connectionId,
    build_token_uuid: token,
    trigger_name: "Pixea trusted previews",
    root_directory: "/",
    branch_includes: ["*"],
    branch_excludes: ["main"],
    path_includes: ["*"],
    path_excludes: [],
    build_command:
      upstreamGuard +
      "; npm ci && npm run infra:check && npm run lint && npm run cf:check && npm run test:cloudflare",
    deploy_command: upstreamGuard + "; npm run cf:branch -- --trusted",
  };
}

export function verifyTrigger(trigger, expected, repo) {
  const actual = {
    ...trigger,
    repo_connection_uuid: checkConnection(trigger.repo_connection, repo),
  };
  if (
    !trigger.trigger_uuid ||
    Object.entries(expected).some(
      ([k, v]) => JSON.stringify(actual[k]) !== JSON.stringify(v),
    )
  )
    throw new Error("Review build trigger filters, credentials and commands");
}

export async function planVariables(request, trigger, variables) {
  const path =
    "/builds/triggers/" + trigger.trigger_uuid + "/environment_variables";
  const live = await request({ method: "GET", path });
  if (
    Object.keys(live).some(
      (k) => !Object.hasOwn(variables, k) || live[k].is_secret !== false,
    )
  )
    throw new Error("Unexpected build variable");
  return Object.entries(variables).some(([k, v]) => live[k]?.value !== v.value)
    ? [{ method: "PATCH", path, body: variables }]
    : [];
}

export async function trustedBuilds(
  request,
  worker,
  repo,
  previewId,
  previewToken,
  connectionId,
  apply = false,
) {
  const get = (path) => request({ method: "GET", path });
  const expected = previewTrigger(worker, repo, connectionId, previewToken);
  if (
    !previewId ||
    !(await get("/builds/tokens")).some(
      (t) => t.build_token_uuid === previewToken,
    )
  )
    throw new Error("Review preview token and database");
  const variables = {
    SKIP_DEPENDENCY_INSTALL: { value: "1", is_secret: false },
    NODE_VERSION: { value: "24", is_secret: false },
    PIXEA_PREVIEW_D1_ID: { value: previewId, is_secret: false },
  };
  async function plan() {
    const triggers = await get("/builds/workers/" + worker.id + "/triggers");
    const others = triggers.filter((t) => t.branch_includes?.join() !== "main");
    const main = triggers.filter((t) => t.branch_includes?.join() === "main");
    if (
      main.length > 1 ||
      others.length > 1 ||
      main.some(
        (t) =>
          !t.build_token_uuid ||
          (t.build_token_uuid === previewToken && !pausedMain(t)) ||
          t.branch_excludes?.length !== 0 ||
          checkConnection(t.repo_connection, repo) !== connectionId,
      )
    )
      throw new Error(
        "Review production trigger before enabling trusted previews",
      );
    if (!others.length)
      return [{ method: "POST", path: "/builds/triggers", body: expected }];
    verifyTrigger(others[0], expected, repo);
    return planVariables(request, others[0], variables);
  }
  let ops = await plan();
  if (apply) {
    for (const op of ops) await request(op);
    ops = await plan();
    if (ops[0]?.method === "PATCH") {
      await request(ops[0]);
      ops = await plan();
    }
    if (ops.length) throw new Error("Preview trigger configuration drift");
  }
  return ops.map((op) =>
    op.method === "POST"
      ? "create repository branch trigger"
      : "set preview build variables",
  );
}
