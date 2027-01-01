import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  baseConfig,
  checkBuild,
  runWrangler,
  targetConfig,
} from "./targets.mjs";
import { checkPreviewBindings } from "./preview-base.mjs";
import targets from "../infra/cloudflare.json" with { type: "json" };
import { previewRouting } from "./access.mjs";
import { request } from "./cloudflare.mjs";
import { pathToFileURL } from "node:url";

export function previewName(branch) {
  if (
    !branch?.trim() ||
    branch.trim() !== branch ||
    /^(refs\/heads\/)?(main|master|prod|production|HEAD)$/i.test(branch)
  ) {
    throw new Error("Specify a non-production branch for the preview");
  }
  // This demo branch serves the studio on its own Access-protected origin.
  if (branch === "demo/lipa-dev") return "lipa-dev";
  const slug = branch
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 25)
    .replace(/^-|-$/g, "");
  const suffix = createHash("sha256").update(branch).digest("hex").slice(0, 10);
  return (slug || "branch") + "-" + suffix;
}

export function trustedPreviewName(branch) {
  return branch === "main" ? "dev" : previewName(branch);
}

export function previewConfig(config, databaseId, name) {
  const target = targetConfig(config, "preview", databaseId);
  if (name === "lipa-dev") {
    // Same test courier as dev. Keep scheduled retention on dev alone.
    target.previews.vars.PIXEA_SHIPPING = JSON.stringify({
      courier: { fee: 390, collection: 100 },
    });
  }
  if (name === "dev") {
    target.main = "retention/preview.mjs";
    // A test checkout with no bank account or external payment side effect.
    target.previews.vars.PIXEA_SHIPPING = JSON.stringify({
      courier: { fee: 390, collection: 100 },
    });
    target.previews.vars.PIXEA_CORRECTIONS = "1";
    target.migrations = [
      { tag: "preview-retention-v1", new_sqlite_classes: ["PreviewRetention"] },
    ];
  }
  return target;
}

// Wrangler preserves existing preview secrets on redeploy. Verify both
// possible sources of inherited bindings before uploading branch code.
export async function checkPreviewTarget(
  request,
  name,
  previewId,
  trusted = false,
) {
  const path = "/workers/workers/" + targets.worker;
  const get = (path) => request({ method: "GET", path });
  const parent = await get(path);
  if (parent.name !== targets.worker || !parent.id)
    throw new Error("Unknown preview parent");
  function check(env) {
    const missing = checkPreviewBindings(env, targets, previewId);
    if (
      missing.generateAuth ||
      missing.missingMailKey ||
      Object.keys(missing.add).length
    )
      throw new Error("Incomplete preview bindings");
  }
  check(parent.previews_base_config?.env ?? {});
  const previews = await get(
    path + "/previews?per_page=100&name=" + encodeURIComponent(name),
  );
  const existing = previews.find((p) => p.name === name);
  if (trusted) {
    if (
      parent.subdomain?.enabled !== false ||
      parent.subdomain?.previews_enabled !== true
    )
      throw new Error("Review shared Worker routing");
    const probe = existing?.deployed_on
      ? existing
      : (await get(path + "/previews")).find((p) => p.deployed_on);
    if (!probe?.urls?.length) throw new Error("Missing preview URLs");
    for (const url of probe.urls) await checkLogin(url);
  }
  if (existing?.deployed_on) {
    const { ASSETS, ...env } = (
      await get(path + "/previews/" + existing.id + "/deployments/latest")
    ).env;
    if (ASSETS?.type !== "assets")
      throw new Error("Review existing preview assets");
    check(env);
  }
}

// A deployment token doesn't need access to the team's email addresses.
// The operator verifies the policy. CI checks the signed-out redirect on a
// deployed branch before uploading to the same preview-only destination.
export async function checkLogin(url, send = fetch) {
  const origin = new URL(url);
  if (
    origin.protocol !== "https:" ||
    !/^(?:(?:dev|lipa-dev|[a-z0-9-]+-[a-f0-9]{10})\.pixea\.sk|[-a-z0-9]+-pixea-production\.[a-z0-9-]+\.workers\.dev)$/.test(
      origin.hostname,
    ) ||
    origin.port ||
    origin.username ||
    origin.password
  )
    throw new Error("Expected an existing Pixea preview");
  const response = await send(origin.origin + "/favicon.ico", {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  if (![302, 303, 307].includes(response.status))
    throw new Error("Preview did not redirect to Access");
  const login = new URL(response.headers.get("location"));
  if (
    login.protocol !== "https:" ||
    !login.hostname.endsWith(".cloudflareaccess.com") ||
    login.pathname !== "/cdn-cgi/access/login/" + origin.hostname
  )
    throw new Error("Unexpected preview login destination");
}

export function checkTrustedBuild(vars) {
  if (
    vars.WORKERS_CI !== "1" ||
    !vars.WORKERS_CI_BRANCH ||
    /^(refs|dependabot|renovate)\//i.test(vars.WORKERS_CI_BRANCH) ||
    !/^[a-f0-9]{40}$/.test(vars.WORKERS_CI_COMMIT_SHA ?? "")
  )
    throw new Error("Expected a trusted repository push");
  checkBuild("preview", vars, true);
  return trustedPreviewName(vars.WORKERS_CI_BRANCH);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const dryRun = process.argv[2] === "--dry-run";
  const trusted = process.argv[2] === "--trusted";
  if (process.argv.length !== (dryRun || trusted ? 3 : 2))
    throw new Error("Unexpected arguments");
  if (!trusted && !dryRun) checkBuild("preview", process.env);
  const branch = dryRun
    ? "test/preview"
    : process.env.WORKERS_CI_BRANCH ||
      execFileSync("git", ["branch", "--show-current"], {
        encoding: "utf8",
      }).trim();
  const name = trusted ? checkTrustedBuild(process.env) : previewName(branch);
  const config = previewConfig(
    baseConfig(),
    process.env.PIXEA_PREVIEW_D1_ID,
    dryRun ? "dev" : name,
  );
  if (!dryRun) {
    if (!trusted) {
      const { enabled } = await previewRouting(
        request,
        config.name,
        process.env.PIXEA_PREVIEW_EMAILS,
      );
      if (!enabled) throw new Error("Enable protected preview URLs first");
    }
    await checkPreviewTarget(
      request,
      name,
      process.env.PIXEA_PREVIEW_D1_ID,
      trusted,
    );
    config.preview_urls = true;
  }
  runWrangler(config, dryRun, name);
}
