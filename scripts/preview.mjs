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
  const slug = branch
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 25)
    .replace(/^-|-$/g, "");
  const suffix = createHash("sha256").update(branch).digest("hex").slice(0, 10);
  return (slug || "branch") + "-" + suffix;
}

export function previewConfig(config, databaseId) {
  return targetConfig(config, "preview", databaseId);
}

// Wrangler preserves existing preview secrets on redeploy. Verify both
// possible sources of inherited bindings before uploading branch code.
export async function checkPreviewTarget(request, name, previewId) {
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
  const existing = (await get(path + "/previews")).find((p) => p.name === name);
  if (existing?.deployed_on) {
    const { ASSETS, ...env } = (
      await get(path + "/previews/" + existing.id + "/deployments/latest")
    ).env;
    if (ASSETS?.type !== "assets")
      throw new Error("Review existing preview assets");
    check(env);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const dryRun = process.argv[2] === "--dry-run";
  if (process.argv.length !== (dryRun ? 3 : 2))
    throw new Error("Unexpected arguments");
  if (!dryRun) checkBuild("preview", process.env);
  const branch = dryRun
    ? "test/preview"
    : process.env.WORKERS_CI_BRANCH ||
      execFileSync("git", ["branch", "--show-current"], {
        encoding: "utf8",
      }).trim();
  const name = previewName(branch);
  const config = previewConfig(baseConfig(), process.env.PIXEA_PREVIEW_D1_ID);
  if (!dryRun) {
    const { enabled } = await previewRouting(
      request,
      config.name,
      process.env.PIXEA_PREVIEW_EMAILS,
    );
    if (!enabled) throw new Error("Enable protected preview URLs first");
    await checkPreviewTarget(request, name, process.env.PIXEA_PREVIEW_D1_ID);
    config.preview_urls = true;
  }
  runWrangler(config, dryRun, name);
}
