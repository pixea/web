import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";

import { routing } from "@/i18n/routing";
import { uuidV4 } from "@/utils/uuid";
import { locales } from "@/i18n/locales";

const handleI18nRouting = createMiddleware(routing);
const localizedPathnames = new Set(Object.keys(routing.pathnames));
const localePrefix = new RegExp(`^/(${locales.join("|")})(/.*)?$`);
const cartPaths = Object.entries(routing.pathnames["/order"]).map(
  ([locale, route]) => `/${locale}${route}`,
);

export default function proxy(request: NextRequest) {
  const { pathname, protocol } = request.nextUrl;
  if (!localizedPathnames.has(pathname) && !localePrefix.test(pathname)) {
    return NextResponse.next();
  }

  const isCart = cartPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  // Only print checkout and receipts can be framed inside a gallery.
  // Never rely on client-provided headers for a gallery identity.
  const receipt = Object.entries(routing.pathnames["/receipt/[id]"]).some(
    ([lang, path]) => pathname.startsWith("/" + lang + path.split("[id]")[0]),
  );
  const gallery = request.nextUrl.searchParams.get("gallery");
  const frame =
    (isCart || receipt) && gallery && uuidV4.test(gallery) ? gallery : "";
  const embedded = frame || request.headers.get("sec-fetch-dest") === "iframe";
  const policy = [
    routing.pathnames["/terms"],
    routing.pathnames["/privacy"],
  ].some((routes) =>
    Object.entries(routes).some(
      ([lang, route]) => pathname === "/" + lang + route,
    ),
  );
  const surface = policy
    ? "policy"
    : isCart || receipt
      ? embedded
        ? "embedded"
        : "order"
      : "site";
  request.headers.set("x-pixea-surface", surface);
  request.headers.set("x-pixea-gallery", frame);
  const respond = () => {
    const response = handleI18nRouting(request);
    if (isCart || receipt)
      response.headers.set("Content-Security-Policy", "frame-ancestors 'self'");
    return response;
  };
  if (!isCart) return respond();

  // The initial render and the browser must see the same private cart.
  const current = request.cookies.get("cartId")?.value;
  const cartId =
    current && uuidV4.test(current) ? current : crypto.randomUUID();
  request.cookies.set("cartId", cartId);
  const response = respond();
  response.cookies.set("cartId", cartId, {
    maxAge: 60 * 60 * 24 * 31,
    httpOnly: true,
    secure: protocol === "https:",
    path: "/",
    sameSite: "lax",
  });
  return response;
}
