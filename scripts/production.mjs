import { migrateProduction } from "./migrations.mjs";
import { request } from "./cloudflare.mjs";
import {
  baseConfig,
  checkBuild,
  runWrangler,
  runWranglerCommand,
  targetConfig,
} from "./targets.mjs";

const dryRun = process.argv[2] === "--dry-run";
if (process.argv.length !== (dryRun ? 3 : 2))
  throw new Error("Unexpected arguments");
if (!dryRun) checkBuild("production", process.env);
const config = targetConfig(
  baseConfig(),
  "production",
  process.env.PIXEA_PRODUCTION_D1_ID,
);
// Wrangler deploy always writes both subdomain flags. Preserve the operator's
// live preview setting, including an emergency shutdown. Never turn on production.
if (!dryRun) {
  const route = await request({
    method: "GET",
    path: "/workers/scripts/" + config.name + "/subdomain",
  });
  if (route.enabled !== false || typeof route.previews_enabled !== "boolean")
    throw new Error("Review production workers.dev routing");
  config.preview_urls = route.previews_enabled;
  const [database] = config.d1_databases;
  await migrateProduction(request, database.database_id, () =>
    runWranglerCommand({ d1_databases: [database] }, [
      "d1",
      "migrations",
      "apply",
      database.binding,
      "--remote",
      "--force",
    ]),
  );
}
config.main = "retention/worker.mjs";
config.triggers = {
  crons: ["17 3 * * *", "0 * * * *", "* * * * *", "*/5 * * * *"],
};
runWrangler(config, dryRun);
