import { github } from "./main.mjs";
import { request, zoneRead } from "./cloudflare.mjs";
import { storefrontAccess } from "./access.mjs";
import { privateStorefront } from "./storefront.mjs";
import { inspect } from "./infrastructure.mjs";
import { databaseID } from "./targets.mjs";
import targets from "../infra/cloudflare.json" with { type: "json" };

const flag = process.argv[2];
if (
  process.argv.length > 3 ||
  (flag !== undefined && !["--configure-access", "--apply"].includes(flag))
)
  throw new Error("Unexpected arguments");
const emails = process.env.PIXEA_PREVIEW_EMAILS;
const { ids, create } = await inspect(request, targets);
if (create.length) throw new Error("Complete the storage plan first");
for (const [k, v] of Object.entries(ids)) databaseID(k, v);
const access = await storefrontAccess(
  request,
  emails,
  flag === "--configure-access",
);
console.log("Private storefront Access", access);
if (!access.verified) {
  process.exitCode = 2;
} else if (flag !== "--configure-access") {
  const sha = (await github("branches/main")).commit.sha;
  const result = await privateStorefront(request, zoneRead, {
    sha,
    emails,
    productionId: ids.production,
    release: process.env.PIXEA_RELEASE_VERSION,
    apply: flag === "--apply",
  });
  console.log("Protected main", sha, result);
  if (result.promote || result.attach) process.exitCode = 2;
}
