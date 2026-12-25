import {
  baseConfig,
  checkBuild,
  runWrangler,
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
runWrangler(config, dryRun);
