import { eq, and, gt } from "drizzle-orm";
import db from "@/db";
import { orders, verificationTokens } from "@/db/schema";
import { tokenDigest } from "@/shop/mail";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const order = await db().query.orders.findFirst({ where: eq(orders.id, id) });
  if (!order) return new Response(null, { status: 404 });
  const lang = order.snapshot.locale;
  const callbackUrl = "/" + lang + "/receipt/" + id;
  const valid =
    token.length === 64 &&
    (await db().query.verificationTokens.findFirst({
      where: and(
        eq(verificationTokens.identifier, order.email),
        eq(verificationTokens.token, tokenDigest(token)),
        gt(verificationTokens.expires, new Date()),
      ),
    }));
  const url = valid
    ? "/api/auth/callback/resend?" +
      new URLSearchParams({ email: order.email, token, callbackUrl })
    : "/" + lang + "/auth?redirect=" + encodeURIComponent(callbackUrl);
  return new Response(null, {
    status: 303,
    headers: {
      Location: url,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
