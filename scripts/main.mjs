import { pathToFileURL } from "node:url";
import rules from "../infra/main.json" with { type: "json" };

// No repository credentials are needed in Workers Builds.
async function github(path, body) {
  const token = process.env.GITHUB_TOKEN;
  if (body && !token)
    throw new Error("Set a scoped GITHUB_TOKEN for pixea/web");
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
