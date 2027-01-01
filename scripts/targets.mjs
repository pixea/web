import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import targets from "../infra/cloudflare.json" with { type: "json" };

export function databaseID(
  env,
  value,
  fingerprint = targets[env]?.databaseFingerprint,
) {
  if (
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value ?? "") ||
    createHash("sha256").update(value).digest("hex") !== fingerprint
  ) {
    throw new Error("Missing or unexpected D1 database for " + env);
  }
  return value;
}

export function targetConfig(config, env, id, inventory = targets) {
  const target = inventory[env];
  const production = env === "production";
  if (
    !target ||
    (!production && env !== "preview") ||
    inventory.preview.databaseFingerprint ===
      inventory.production.databaseFingerprint ||
    inventory.preview.bucket === inventory.production.bucket ||
    inventory.worker !== "pixea-production"
  ) {
    throw new Error("Expected distinct production and preview resources");
  }
  for (const k of ["production", "preview"]) {
    if (
      inventory[k].worker !== undefined ||
      inventory[k].database !== "pixea-" + k ||
      inventory[k].bucket !== "pixea-photos-" + k
    )
      throw new Error("Mismatched resource for " + k);
  }
  databaseID(env, id, target.databaseFingerprint);
  if (
    config.name !== inventory.worker ||
    config.build?.command !== "node scripts/local.mjs" ||
    config.workers_dev !== false ||
    config.preview_urls !== false ||
    "routes" in config ||
    "route" in config ||
    config.main !== "streaming/worker.js" ||
    !isDeepStrictEqual(config.vars, { AUTH_TRUST_HOST: "true" }) ||
    !isDeepStrictEqual(config.d1_databases, [
      {
        binding: "DB",
        database_name: inventory.preview.database,
        migrations_dir: "drizzle/d1",
      },
    ]) ||
    !isDeepStrictEqual(config.r2_buckets, [
      { binding: "PHOTOS", bucket_name: inventory.preview.bucket },
    ]) ||
    !isDeepStrictEqual(config.ratelimits, [
      {
        name: "CONTACT_LIMIT",
        namespace_id: "1001",
        simple: { limit: 5, period: 60 },
      },
      {
        name: "ORDER_LIMIT",
        namespace_id: "1002",
        simple: { limit: 5, period: 60 },
      },
    ]) ||
    config.analytics_engine_datasets ||
    config.secrets ||
    config.previews ||
    config.env
  ) {
    throw new Error("Unexpected default Wrangler settings");
  }
  // Copy build settings explicitly. Never inherit routes, secrets, or extra bindings.
  const worker = {
    name: inventory.worker,
    main: config.main,
    compatibility_date: config.compatibility_date,
    compatibility_flags: config.compatibility_flags,
    keep_names: false,
    workers_dev: false,
    preview_urls: false,
    assets: { directory: ".open-next/assets", binding: "ASSETS" },
  };
  const timingLimit = {
    name: "TIMING_LIMIT",
    namespace_id: production ? "1003" : "2003",
    simple: { limit: 90, period: 60 },
  };
  const bindings = {
    analytics_engine_datasets: [
      { binding: "ORDER_METRICS", dataset: "pixea_orders_" + env },
    ],
    vars: {
      AUTH_TRUST_HOST: "true",
      PIXEA_ENVIRONMENT: env,
      ...(production && {
        AUTH_URL: "https://pixea.sk",
        PIXEA_MCP: "private",
        PIXEA_GOOGLE_CLIENT_ID: target.googleClientId,
      }),
    },
    d1_databases: [
      {
        binding: "DB",
        database_name: target.database,
        database_id: id,
        migrations_dir: "drizzle/d1",
      },
    ],
    r2_buckets: [
      {
        binding: "PHOTOS",
        bucket_name: target.bucket,
        ...(production && { jurisdiction: "eu" }),
      },
    ],
    images: { binding: "IMAGES" },
  };
  return production
    ? {
        ...worker,
        ...bindings,
        ratelimits: [...config.ratelimits, timingLimit],
        secrets: { required: ["AUTH_SECRET", "AUTH_RESEND_KEY"] },
      }
    : {
        ...worker,
        previews: {
          ...bindings,
          ratelimits: [
            timingLimit,
            {
              name: "ORDER_LIMIT",
              namespace_id: "2002",
              simple: { limit: 5, period: 60 },
            },
          ],
        },
      };
}

export function checkBuild(env, vars, trusted = false) {
  if (!["production", "preview"].includes(env))
    throw new Error("Invalid build target");
  const production = env === "production";
  const branch = vars.WORKERS_CI_BRANCH;
  if (
    production &&
    (vars.WORKERS_CI !== "1" ||
      branch !== "main" ||
      !/^[a-f0-9]{40}$/.test(vars.WORKERS_CI_COMMIT_SHA ?? ""))
  ) {
    throw new Error("Production requires a main build in Workers Builds");
  }
  if (
    (vars.WRANGLER_CI_OVERRIDE_NAME &&
      vars.WRANGLER_CI_OVERRIDE_NAME !== targets.worker) ||
    (!production && vars.WORKERS_CI && !trusted) ||
    vars.CLOUDFLARE_ENV ||
    vars.OPENAI_API_KEY ||
    vars.PIXEA_FIO_TOKEN ||
    vars.PACKETA_API_KEY ||
    vars.PACKETA_API_PASSWORD ||
    vars.PACKETA_SENDER ||
    vars.PACKETA_WEIGHT_KG ||
    vars.PIXEA_FIO_MODE ||
    vars.PIXEA_INVOICES ||
    vars.PIXEA_VERTECO_MODE ||
    vars.PIXEA_VERTECO_CLIENT_ID ||
    vars.PIXEA_VERTECO_CLIENT_SECRET ||
    vars.PIXEA_INVOICE_SAMPLE ||
    vars.PIXEA_IBAN ||
    vars.PIXEA_BENEFICIARY ||
    vars.AUTH_SECRET ||
    vars.AUTH_RESEND_KEY ||
    vars.PIXEA_PREVIEW_RESEND_KEY ||
    vars.PIXEA_INBOUND_RESEND_KEY ||
    Object.keys(vars).some((name) => /^PIXEA_.+_WEBHOOK_SECRET$/.test(name)) ||
    vars.PIXEA_MAIL_ORIGIN ||
    vars.PIXEA_SUPPORT_INBOXES ||
    vars.PIXEA_REPLY_DOMAIN ||
    vars[production ? "PIXEA_PREVIEW_D1_ID" : "PIXEA_PRODUCTION_D1_ID"]
  ) {
    throw new Error("Unexpected build environment for " + env);
  }
}

export function runWrangler(config, dryRun, name, testBundle = false) {
  // Wrangler preview has no --dry-run. Validate its effective bindings via deploy --dry-run.
  const { previews, ...worker } = config;
  const effective = dryRun && previews ? { ...worker, ...previews } : config;
  const command = dryRun
    ? [
        "deploy",
        "--dry-run",
        ...(testBundle ? ["--outdir", ".open-next/test-bundle"] : []),
      ]
    : previews
      ? ["preview", "--name", name]
      : ["deploy"];
  runWranglerCommand(effective, command);
}

export function runWranglerCommand(config, command) {
  const path = ".wrangler-target-" + process.pid + ".json";
  writeFileSync(path, JSON.stringify(config), { flag: "wx", mode: 0o600 });
  try {
    execFileSync(
      process.execPath,
      ["node_modules/wrangler/bin/wrangler.js", ...command, "--config", path],
      { stdio: "inherit" },
    );
  } finally {
    rmSync(path, { force: true });
  }
}

export const baseConfig = () =>
  JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
