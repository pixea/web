import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import getDb from "@/db";
import { guestCartId, storedCart } from "@/db/cart";
import { openGrant, resumeSeconds, sealGrant, shareCookie } from "@/db/phone";
import type { ShoppingCart } from "@/db/validation";
import { digest } from "@/shop/orders";
import { getPhotos } from "@/utils/s3";
import { readReturnToken } from "../../../../retention/resume.mjs";

const claim = z.object({
  jti: z.uuid(),
  account: z.string().min(1),
  email: z.email(),
  cart: z.string().min(1),
  saved: z.iso.datetime(),
});

function reply(status: number) {
  return new Response(null, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function POST(request: NextRequest) {
  const secret = process.env.AUTH_SECRET;
  if (
    !secret ||
    request.headers.get("origin") !== request.nextUrl.origin ||
    request.headers.get("content-type") !== "application/json"
  )
    return reply(403);
  const input = z
    .object({ token: z.string().min(1).max(2048), confirmed: z.boolean() })
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(410);
  const decoded = await readReturnToken(secret, input.data.token).catch(
    () => null,
  );
  const data = claim.safeParse(decoded);
  const device = await guestCartId();
  if (!data.success || !device) return reply(410);
  const { jti, account, email, cart, saved } = data.data;
  const user = (await auth())?.user;
  if (user && (!user.verified || user.id !== account)) return reply(403);
  const jar = await cookies();
  const existing = jar.get(shareCookie);
  if (existing) {
    const active = await openGrant(existing.value, "access");
    if (
      active &&
      (!active.resume || active.account !== account || active.cart !== cart)
    )
      return reply(403);
  }
  const db = getDb().$client;
  const row = await db
    .prepare(
      "SELECT cart FROM user WHERE id=? AND email=? AND emailVerified IS NOT NULL AND cart IS NOT NULL",
    )
    .bind(account, email)
    .first<{ cart: string }>();
  if (!row) return reply(410);
  const bag: ShoppingCart = JSON.parse(row.cart);
  const files = bag.items?.flatMap((i) => i.files?.items ?? []);
  if (
    bag.id !== cart ||
    bag.saved !== saved ||
    !files?.length ||
    Date.parse(saved) <= Date.now() - 90 * 86400000
  )
    return reply(410);
  const previous =
    !user && !!(await storedCart("guest", device))?.items?.length;
  if (previous && !input.data.confirmed) return reply(409);
  const bucket = getPhotos();
  for (let i = 0; i < files.length; i += 8) {
    const results = await Promise.all(
      files
        .slice(i, i + 8)
        .map(
          async (file) =>
            file.size > 0 &&
            (await bucket.head("original/" + file.s3Key))?.size === file.size,
        ),
    );
    if (results.includes(false)) return reply(422);
  }
  const access =
    !user &&
    (await sealGrant(
      {
        account,
        source: "user",
        cart,
        id: jti,
        resume: { email, previous },
      },
      "access",
    ));
  const now = Date.now();
  // A retry can recover a lost response only in the same browser.
  const used = await db
    .prepare(
      `
    INSERT INTO retentionLog(key,since,state,reason)
    SELECT ?,?,'resumed',? FROM user
    WHERE id=? AND email=? AND emailVerified IS NOT NULL AND cart=?
    ON CONFLICT(key) DO UPDATE SET reason=excluded.reason
    WHERE state='resumed' AND reason=excluded.reason AND since>?
    RETURNING key`,
    )
    .bind(
      "resume:" + jti,
      now,
      digest(["resume", jti, device]),
      account,
      email,
      row.cart,
      now - 120000,
    )
    .first();
  if (!used) return reply(410);
  if (access)
    jar.set(shareCookie, access, {
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: resumeSeconds,
    });
  else if (existing) jar.delete(shareCookie);
  return reply(204);
}
