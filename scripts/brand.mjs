// Copies the logos and icons the site serves from the shared brand package.
// Run after installing a new version of @pixea/brand.
import { copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const assets = {
  "logo/logo.svg": "brand/logo-light.svg",
  "logo/logo-dark.svg": "brand/logo-dark.svg",
  "logo/icon.svg": "brand/icon-light.svg",
  "logo/icon-dark.svg": "brand/icon-dark.svg",
  "icons/favicon.ico": "favicon.ico",
  "icons/favicon.svg": "favicon.svg",
  "icons/apple-touch-icon.png": "apple-touch-icon.png",
  "icons/icon-192.png": "icon-192.png",
  "icons/icon-512.png": "icon-512.png",
  "icons/icon-maskable-512.png": "icon-maskable-512.png",
};

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const [from, to] of Object.entries(assets))
    copyFileSync("node_modules/@pixea/brand/dist/" + from, "public/" + to);
