import { adminAccess } from "../src/db/permissions.ts";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { shipping, merchant } from "../src/shop/delivery.ts";
import { approvedPage, policies } from "../src/lib/shop-content.ts";
import { shopDetails } from "../src/lib/shop-details.ts";

export const counts = `
SELECT
  (SELECT count(*) FROM user WHERE ${adminAccess} AND emailVerified IS NOT NULL AND email IS NOT NULL) staff,
  count(*) products,
  count(*) FILTER (WHERE coalesce(trim(json_extract(pricing,'$.formula')),'')=''
    OR coalesce(json_array_length(size,'$.options'),0)=0
    OR coalesce(trim(json_extract(slug,'$.sk')),'')=''
    OR coalesce(trim(json_extract(slug,'$.en')),'')=''
    OR coalesce(trim(json_extract(name,'$.sk')),'')=''
    OR coalesce(trim(json_extract(name,'$.en')),'')='') incomplete
FROM product WHERE status='active'`;

export function storefrontChecks(read) {
  const missing = [];
  for (const locale of ["en", "sk"]) {
    const pages = read(locale);
    for (const page of ["about", ...policies])
      if (!approvedPage(pages[page])) missing.push(locale + "." + page);
  }
  const { error } = shopDetails.safeParse(read("shop"));
  for (const { path } of error?.issues ?? [])
    missing.push("shop." + path.join("."));
  return missing;
}

export function preflight(data, read) {
  const missing = [];
  if (!data) missing.push("local D1");
  else {
    if (!data.staff) missing.push("verified administrator");
    if (!data.products || data.incomplete)
      missing.push("active bilingual catalog");
  }
  missing.push(...storefrontChecks(read));
  const env = process.env;
  if (!/^https:\/\/[a-z\d.-]+$/i.test(env.PIXEA_MAIL_ORIGIN ?? ""))
    missing.push("PIXEA_MAIL_ORIGIN");
  if (!z.email().safeParse(env.PIXEA_STAFF_EMAIL).success)
    missing.push("PIXEA_STAFF_EMAIL");
  if (!env.AUTH_SECRET?.trim()) missing.push("AUTH_SECRET");
  if (!env.AUTH_RESEND_KEY?.trim()) missing.push("AUTH_RESEND_KEY");
  if (!merchant()) missing.push("transfer beneficiary and IBAN");
  const packeta = [env.PACKETA_API_KEY, env.PACKETA_API_PASSWORD];
  if (packeta.some(Boolean) && !packeta.every((s) => s?.trim()))
    missing.push("Packeta credentials");
  if (!env.PIXEA_SHIPPING) return missing;
  const config = shipping();
  if (!config) missing.push("delivery and payment methods");
  else if (
    config.courier?.collection === undefined &&
    config.zbox?.collection === undefined
  )
    missing.push("collection eligibility");
  return missing;
}

if (import.meta.main) {
  let data;
  try {
    const result = execFileSync(
      process.execPath,
      [
        "node_modules/wrangler/bin/wrangler.js",
        "d1",
        "execute",
        "DB",
        "--local",
        "--json",
        "--command",
        counts,
      ],
      { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" },
    );
    data = JSON.parse(result)[0].results[0];
  } catch {
    data = null;
  }
  const missing = preflight(data, (name) =>
    JSON.parse(readFileSync("content/" + name + ".json", "utf8")),
  );
  if (missing.length) {
    console.error("Shop checks failed", missing.join(", "));
    process.exitCode = 1;
  }
}
