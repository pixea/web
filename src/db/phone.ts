import { decode, encode } from "next-auth/jwt";
import { z } from "zod";

export const shareCookie = "pixea-cart";
export const resumeSeconds = 2 * 60 * 60;
const salt = "pixea:cart:access";

// Opens the bag from a reminder email without signing in.
const grant = z.object({
  source: z.literal("user"),
  account: z.string().min(1),
  cart: z.string(),
  id: z.uuid(),
  resume: z.object({ email: z.email(), previous: z.boolean() }),
});

export type Grant = z.infer<typeof grant>;

export function sealGrant(data: Grant) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Missing secret");
  return encode({ secret, salt, maxAge: resumeSeconds, token: data });
}

export async function openGrant(token: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || typeof token !== "string" || token.length > 2048) return;
  const decoded = await decode({ token, secret, salt }).catch(() => null);
  return grant.safeParse(decoded).data;
}
