import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function previewName(branch) {
  if (!branch || /^(main|master|production|HEAD)$/i.test(branch)) {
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
  if (
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId ?? "")
  ) {
    throw new Error(
      "Set PIXEA_PREVIEW_D1_ID to the UUID of the disposable pixea-preview database"
    );
  }
  if (config.name !== "pixea-preview" || config.routes || config.route) {
    throw new Error(
      "Expected the dedicated preview Worker without custom routes"
    );
  }
  return {
    ...config,
    previews: {
      vars: { AUTH_TRUST_HOST: "true", PIXEA_PREVIEW_GALLERIES: "1" },
      d1_databases: [
        {
          binding: "DB",
          database_id: databaseId,
          database_name: "pixea-preview",
        },
      ],
      r2_buckets: [{ binding: "PHOTOS", bucket_name: "pixea-photos-preview" }],
      images: { binding: "IMAGES" },
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const branch =
    process.env.WORKERS_CI_BRANCH ||
    execFileSync("git", ["branch", "--show-current"], {
      encoding: "utf8",
    }).trim();
  const name = previewName(branch);
  const config = previewConfig(
    JSON.parse(readFileSync("wrangler.jsonc", "utf8")),
    process.env.PIXEA_PREVIEW_D1_ID
  );
  if (!existsSync(config.main)) throw new Error("Run npm run cf:build first");
  // Keep the generated config next to wrangler.jsonc for relative asset paths.
  const path = ".wrangler-preview-" + process.pid + ".json";
  writeFileSync(path, JSON.stringify(config), { flag: "wx" });
  try {
    execFileSync(
      process.execPath,
      [
        "node_modules/wrangler/bin/wrangler.js",
        "preview",
        "--config",
        path,
        "--name",
        name,
      ],
      { stdio: "inherit" }
    );
  } finally {
    rmSync(path, { force: true });
  }
}
