import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";

import { routing } from "@/i18n/routing";
import { uuidV4 } from "@/utils/uuid";
import { locales } from "@/i18n/locales";

const handleI18nRouting = createMiddleware(routing);
const localizedPathnames = new Set(Object.keys(routing.pathnames));
const localePrefix = new RegExp(`^/(${locales.join("|")})(/.*)?$`);
const cartPaths = Object.entries(routing.pathnames["/order"]).map(
  ([locale, route]) => `/${locale}${route}`
);

export default function proxy(request: NextRequest) {
  const { pathname, protocol } = request.nextUrl;
  if (!localizedPathnames.has(pathname) && !localePrefix.test(pathname)) {
    return NextResponse.next();
  }

  const isCart = cartPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
  if (!isCart) return handleI18nRouting(request);

  // The initial render and the browser must see the same private cart.
  const current = request.cookies.get("cartId")?.value;
  const cartId = current && uuidV4.test(current) ? current : crypto.randomUUID();
  request.cookies.set("cartId", cartId);
  const response = handleI18nRouting(request);
  response.cookies.set("cartId", cartId, {
    maxAge: 60 * 60 * 24 * 31,
    httpOnly: true,
    secure: protocol === "https:",
    path: "/",
    sameSite: "lax",
  });
  return response;
}
