import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  baseConfig,
  checkBuild,
  runWrangler,
  targetConfig,
} from "./targets.mjs";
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
  runWrangler(config, dryRun, name);
}
