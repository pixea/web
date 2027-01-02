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
    "/order/resume": {
      en: "/order/resume",
      sk: "/objednavka/pokracovat",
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
    "/products/[id]": {
      en: "/products/[id]",
      sk: "/produkty/[id]",
    },
    "/product/[slug]": {
      en: "/product/[slug]",
      sk: "/produkt/[slug]",
    },
    "/receipt/[id]": {
      en: "/receipt/[id]",
      sk: "/potvrdenie/[id]",
    },
    "/delivery": {
      en: "/delivery",
      sk: "/doprava-a-platba",
    },
    "/terms": {
      en: "/terms",
      sk: "/obchodne-podmienky",
    },
    "/privacy": {
      en: "/privacy",
      sk: "/ochrana-osobnych-udajov",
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
    "/gallery": { en: "/gallery", sk: "/galeria" },
    "/gallery/[id]": { en: "/gallery/[id]", sk: "/galeria/[id]" },
    "/studio/orders": { en: "/studio/orders", sk: "/studio/objednavky" },
    "/studio/clients": { en: "/studio/clients", sk: "/studio/klienti" },
    "/studio/prices": { en: "/studio/prices", sk: "/studio/cennik" },
    "/studio/brand": { en: "/studio/brand", sk: "/studio/znacka" },
    "/gallery/manage": { en: "/gallery/manage", sk: "/galeria/sprava" },
    "/gallery/manage/[id]": {
      en: "/gallery/manage/[id]",
      sk: "/galeria/sprava/[id]",
    },
    "/rewards": { en: "/rewards", sk: "/odmeny" },
    "/margin": { en: "/margin", sk: "/marza" },
    "/orders/feedback": {
      en: "/orders/feedback",
      sk: "/objednavky/hodnotenia",
    },
    "/orders/messages": { en: "/orders/messages", sk: "/objednavky/spravy" },
    "/orders/payments": { en: "/orders/payments", sk: "/objednavky/platby" },
    "/orders/accounting": {
      en: "/orders/accounting",
      sk: "/objednavky/uctovnictvo",
    },
    "/orders/transfers": { en: "/orders/transfers", sk: "/objednavky/prevody" },
    "/orders/attention": {
      en: "/orders/attention",
      sk: "/objednavky/pozornost",
    },
    "/orders/dispatch": {
      en: "/orders/dispatch",
      sk: "/objednavky/expedicia",
    },
    "/orders/production": {
      en: "/orders/production",
      sk: "/objednavky/vyroba",
    },
    "/orders/review": { en: "/orders/review", sk: "/objednavky/kontrola" },
    "/orders/[id]": { en: "/orders/[id]", sk: "/objednavky/[id]" },
    "/changelog": { en: "/changelog", sk: "/co-je-nove" },
    "/dashboard": { en: "/dashboard", sk: "/prehlad" },
    "/orders": {
      en: "/orders",
      sk: "/objednavky",
    },
    "/materials": { en: "/materials", sk: "/material" },
    "/settings": { en: "/settings", sk: "/nastavenia" },
    "/shop-details": { en: "/shop-details", sk: "/udaje-obchodu" },
    "/users/[id]": { en: "/users/[id]", sk: "/pouzivatelia/[id]" },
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
    "/design/product": {
      en: "/design/product",
      sk: "/design/product",
    },
    "/design/photos": {
      en: "/design/photos",
      sk: "/design/photos",
    },
    "/design/order": {
      en: "/design/order",
      sk: "/design/order",
    },
  },
});

export type AppPathnames = keyof (typeof routing)["pathnames"];

// Pages take Link and useRouter from ./navigation, which also drive the
// loading bar.
export const {
  Link: BaseLink,
  useRouter: useBaseRouter,
  redirect,
  usePathname,
  getPathname,
} = createNavigation(routing);
