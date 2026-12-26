import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import rules from "../infra/main.json" with { type: "json" };

// Keep browser credentials in GitHub CLI. Never print or extract its token.
export function cliClient(
  run = spawnSync,
  interactive = process.stdin.isTTY && process.stderr.isTTY,
) {
  let ready = false;
  return (path, body) => {
    if (!ready) {
      const status = run("gh", ["auth", "status", "--hostname", "github.com"], {
        stdio: "ignore",
      });
      if (status.error?.code === "ENOENT")
        throw new Error(
          "Install GitHub CLI from https://cli.github.com/ and retry",
        );
      if (status.status !== 0) {
        if (!interactive)
          throw new Error(
            "Run gh auth login --hostname github.com --web in a terminal first",
          );
        const login = run(
          "gh",
          ["auth", "login", "--hostname", "github.com", "--web"],
          { stdio: "inherit" },
        );
        if (login.status !== 0)
          throw new Error("GitHub login did not complete");
      }
      ready = true;
    }
    const list = path.startsWith("rulesets?");
    const args = ["api", "--hostname", "github.com", "repos/pixea/web/" + path];
    if (body) args.push("--method", "POST", "--input", "-");
    if (list) args.push("--paginate", "--jq", ".[] | @json");
    const result = run("gh", args, {
      encoding: "utf8",
      input: body ? JSON.stringify(body) : undefined,
      stdio: ["pipe", "pipe", "inherit"],
    });
    if (result.status !== 0)
      throw new Error(
        "GitHub request failed for " + path + ". Check pixea/web permissions.",
      );
    return list
      ? result.stdout
          .trim()
          .split(/\r?\n/)
          .filter(Boolean)
          .map((line) => JSON.parse(line))
      : JSON.parse(result.stdout);
  };
}
const cli = cliClient();
export async function github(path, body) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) return cli(path, body);
  const res = await fetch("https://api.github.com/repos/pixea/web/" + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: {
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(token && { Authorization: "Bearer " + token }),
    },
    body: body && JSON.stringify(body),
  });
  if (!res.ok || res.headers.get("link")?.includes('rel="next"'))
    throw new Error(
      "Incomplete GitHub inventory for " + path + " (" + res.status + ")",
    );
  return res.json();
}

export async function protectMain(api = github, apply = false) {
  const branch = await api("branches/main");
  if (branch.name !== "main" || typeof branch.protected !== "boolean")
    throw new Error("Cannot verify main");
  const existing = await api("rulesets?per_page=100");
  const owned = existing.filter((r) => r.name === rules.name);
  if (!owned.length) {
    if (branch.protected || existing.some((r) => r.target === "branch"))
      throw new Error(
        "Review existing branch protection before adding Pixea rules",
      );
    if (!apply) return { create: true };
    await api("rulesets", rules);
    const after = await protectMain(api);
    if (after.create) throw new Error("Verify main ruleset creation");
    return after;
  }
  if (owned.length !== 1 || !Number.isInteger(owned[0].id))
    throw new Error("Ambiguous main ruleset");
  const live = await api("rulesets/" + owned[0].id);
  const refs = live.conditions?.ref_name;
  if (
    !branch.protected ||
    live.target !== "branch" ||
    live.enforcement !== "active" ||
    live.source !== "pixea/web" ||
    refs?.include?.length !== 1 ||
    refs.include[0] !== "refs/heads/main" ||
    refs.exclude?.length !== 0 ||
    live.bypass_actors?.length !== 0 ||
    !rules.rules.every((rule) =>
      live.rules?.some(
        (r) =>
          r.type === rule.type &&
          (r.type !== "pull_request" ||
            r.parameters?.required_review_thread_resolution === true),
      ),
    )
  )
    throw new Error("Review main ruleset and bypass permissions");
  return { create: false };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const apply = process.argv[2] === "--apply";
  if (process.argv.length !== (apply ? 3 : 2))
    throw new Error("Unexpected arguments");
  const plan = await protectMain(github, apply);
  console.log("Main protection", plan);
  if (plan.create) process.exitCode = 2;
}
