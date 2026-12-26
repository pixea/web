import { readFileSync } from "node:fs";
import {
  approvedPage,
  contactDetails,
  policies,
} from "../src/lib/shop-content.ts";

const read = (file) => JSON.parse(readFileSync(`content/${file}.json`, "utf8"));
const missing = [];
for (const locale of ["en", "sk"]) {
  const pages = read(locale);
  for (const page of ["about", ...policies]) {
    if (!approvedPage(pages[page])) missing.push(`${locale}.${page}`);
  }
}
for (const [field, value] of Object.entries(contactDetails(read("contact")))) {
  if (!value) missing.push(`contact.${field}`);
}
if (missing.length) {
  console.error("Missing or invalid storefront content", missing.join(", "));
  process.exitCode = 1;
}
