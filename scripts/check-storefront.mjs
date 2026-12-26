import { readFileSync } from "node:fs";
import { storefrontChecks } from "./shop-preflight.mjs";

const missing = storefrontChecks((file) =>
  JSON.parse(readFileSync(`content/${file}.json`, "utf8")),
);
if (missing.length) {
  console.error("Missing or invalid storefront content", missing.join(", "));
  process.exitCode = 1;
}
