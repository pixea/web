import { readFileSync, writeFileSync } from "node:fs";
import { grammar } from "ohm-js";
import { pathToFileURL } from "node:url";

export function priceRecipe() {
  const source = readFileSync("src/utils/price.ohm", "utf8");
  return grammar(source).toRecipe() + "\n";
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  writeFileSync("src/utils/price.ohm.json", priceRecipe());
}
