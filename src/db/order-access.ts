import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNotNull } from "drizzle-orm";
import type { Locales } from "@/i18n/locales";
import getDb from "@/db";
import { orders, verificationTokens } from "./schema";

function digest(token: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Missing Auth.js secret");
  return createHash("sha256")
    .update(token + secret)
    .digest("hex");
}

export async function createOrderLink(
  id: string,
  locale: Locales,
  validHours = Number(process.env.PIXEA_LINK_HOURS ?? 24),
  conversation = false,
) {
  if (!Number.isFinite(validHours) || validHours <= 0)
    throw new Error("Invalid order link lifetime");
  const db = getDb();
  const order = await db.query.orders.findFirst({
    columns: { email: true },
    where: and(eq(orders.id, id), isNotNull(orders.snapshot)),
  });
  if (!order) throw new Error("Order unavailable");
  const key = randomBytes(32).toString("base64url");
  await db.insert(verificationTokens).values({
    identifier: order.email,
    token: digest(`${locale}.${id}.${key}`),
    expires: new Date(Date.now() + validHours * 3600000),
  });
  return `/${locale}/auth?order=${id}${conversation ? "&conversation=1" : ""}#${key}`;
}

export async function getOrderAddress(id: string, token: string) {
  const [record] = await getDb()
    .select({ email: orders.email, userId: orders.userId })
    .from(orders)
    .innerJoin(
      verificationTokens,
      eq(orders.email, verificationTokens.identifier),
    )
    .where(
      and(
        eq(orders.id, id),
        isNotNull(orders.snapshot),
        eq(verificationTokens.token, digest(token)),
        gt(verificationTokens.expires, new Date()),
      ),
    );
  return record;
}

export async function consumeOrderLink(email: string, token: string) {
  await getDb()
    .delete(verificationTokens)
    .where(
      and(
        eq(verificationTokens.identifier, email),
        eq(verificationTokens.token, digest(token)),
      ),
    );
}
