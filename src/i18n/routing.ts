import { defineRouting } from "next-intl/routing";
import { createNavigation } from "next-intl/navigation";

export const routing = defineRouting({
  // A list of all locales that are supported
  locales: ["en", "sk"],

  // Used when no locale matches
  defaultLocale: "en",

  // The `pathnames` object holds pairs of internal and
  // external paths. Based on the locale, the external
  // paths are rewritten to the shared, internal ones.
  pathnames: {
    "/": {
      en: "/",
      sk: "/",
    },
    "/order": {
      en: "/order",
      sk: "/objednavka",
    },
    "/order/selection": {
      en: "/order/selection",
      sk: "/objednavka/vyber",
    },
    "/order/item/[id]": {
      en: "/order/item/[id]",
      sk: "/objednavka/polozka/[id]",
    },
    "/products": {
      en: "/products",
      sk: "/produkty",
    },
    "/product/[slug]": {
      en: "/product/[slug]",
      sk: "/produkt/[slug]",
    },
    "/about": {
      en: "/about",
      sk: "/o-nas",
    },
    "/contact": {
      en: "/contact",
      sk: "/kontakt",
    },
    "/auth": {
      en: "/auth",
      sk: "/auth",
    },
    "/auth/verify": {
      en: "/auth/verify",
      sk: "/auth/verify",
    },
    "/orders": {
      en: "/orders",
      sk: "/objednavky",
    },
    "/users": {
      en: "/users",
      sk: "/pouzivatelia",
    },
    "/design": {
      en: "/design",
      sk: "/design",
    },
    "/design/home": {
      en: "/design/home",
      sk: "/design/home",
    },
    "/design/photos": {
      en: "/design/photos",
      sk: "/design/photos",
    },
    "/design/order": {
      en: "/design/order",
      sk: "/design/order",
    },
    "/design/delivery": {
      en: "/design/delivery",
      sk: "/design/delivery",
    },
    "/design/check": {
      en: "/design/check",
      sk: "/design/check",
    },
  },
});

export type AppPathnames = keyof (typeof routing)["pathnames"];

// Lightweight wrappers around Next.js' navigation APIs
// that will consider the routing configuration
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
