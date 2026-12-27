import { decode, encode } from "next-auth/jwt";
import { z } from "zod";

export const shareCookie = "pixea-cart";
export const resumeSeconds = 2 * 60 * 60;
export const inviteSeconds = 600;
export const accessSeconds = 24 * 60 * 60;

const grant = z.object({
  source: z.enum(["user", "guest"]),
  account: z.string().min(1),
  cart: z.string(),
  id: z.uuid(),
  resume: z.object({ email: z.email(), previous: z.boolean() }).optional(),
});

export type Grant = z.infer<typeof grant>;

export function sealGrant(data: Grant, purpose: "invite" | "access") {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Missing secret");
  return encode({
    secret,
    salt: "pixea:cart:" + purpose,
    maxAge:
      purpose === "invite"
        ? inviteSeconds
        : data.resume
          ? resumeSeconds
          : accessSeconds,
    token: data,
  });
}

export async function openGrant(token: string, purpose: "invite" | "access") {
  const secret = process.env.AUTH_SECRET;
  if (!secret || typeof token !== "string" || token.length > 2048) return;
  const decoded = await decode({
    token,
    secret,
    salt: "pixea:cart:" + purpose,
  }).catch(() => null);
  return grant.safeParse(decoded).data;
}
