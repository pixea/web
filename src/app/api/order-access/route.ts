import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { z } from "zod";
import { auth, handlers } from "@/auth";
import { localeCookie } from "@/db/sign-in";
import { readCart } from "@/db/cart";
import { consumeOrderLink, getOrderAddress } from "@/db/order-access";
import { getPathname } from "@/i18n/routing";
import { accountOrder } from "@/shop/orders";

const input = z.object({
  id: z.uuid(),
  locale: z.enum(["en", "sk"]),
  key: z.string().regex(/^[A-Za-z0-9_-]{43}$/).or(z.literal("")),
  confirmed: z.boolean(),
});

export async function POST(request: NextRequest) {
  const denied = () => new Response(null, { status: 401 });
  if (
    request.headers.get("content-type") !== "application/json" ||
    request.headers.get("origin") !== request.nextUrl.origin
  )
    return denied();
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return denied();
  const { id, locale, key, confirmed } = parsed.data;
  const token = `${locale}.${id}.${key}`;
  const user = (await auth())?.user;
  if (user?.verified) {
    const receipt = await accountOrder(id, user);
    if (!receipt) return new Response(null, { status: 403 });
    if (key) await consumeOrderLink(receipt.email, token);
    return new Response(null, { status: 204 });
  }

  if (!key) return denied();
  const order = await getOrderAddress(id, token);
  if (!order) return denied();
  if (
    user &&
    (user.email?.toLowerCase() !== order.email ||
      (order.userId && order.userId !== user.id))
  )
    return new Response(null, { status: 403 });
  if (!confirmed && !user && (await readCart())?.content.items?.length)
    return new Response(order.email, {
      status: 409,
      headers: { "Cache-Control": "no-store" },
    });

  const callbackUrl = getPathname({
    locale,
    href: { pathname: "/receipt/[id]", params: { id } },
  });
  const url = new URL("/api/auth/callback/resend", request.url);
  url.search = new URLSearchParams({
    email: order.email,
    token,
    callbackUrl,
  }).toString();
  const jar = await cookies();
  // A code requested earlier in this browser may belong to another person.
  jar.delete(localeCookie);
  jar.set("email", order.email, { httpOnly: true, sameSite: "lax", path: "/" });
  // Auth.js consumes the token once and creates the same session as code sign-in.
  const result = await handlers.GET(
    new NextRequest(url, { headers: request.headers })
  );
  jar.delete("email");
  if (result.headers.get("location") !== url.origin + callbackUrl)
    return denied();
  const headers = new Headers({ "Cache-Control": "no-store" });
  for (const value of result.headers.getSetCookie())
    headers.append("Set-Cookie", value);
  return new Response(null, { status: 204, headers });
}
