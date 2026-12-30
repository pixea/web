"use server";

import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { auth, signIn } from "@/auth";
import { hasSharedCart } from "@/db/cart";
import {
  consumeChallenge,
  googleCustomer,
  pendingGoogleLink,
} from "@/db/google";
import { createSession, sessionAge } from "@/db/sign-in";
import { googleClient } from "@/lib/google";
import { destination } from "./destination";

const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const digest = (value: string) =>
  createHash("sha256").update(value).digest("base64url");
const claims = z.object({
  email: z.email().toLowerCase(),
  email_verified: z.literal(true),
  sub: z.string().min(1).max(255),
  hd: z.string().min(1).optional(),
});

async function config() {
  const google = await googleClient();
  if (
    !google ||
    (await headers()).get("origin") !== google.origin ||
    (await hasSharedCart()) ||
    (await auth())
  )
    return;
  const secure = google.origin.startsWith("https:");
  return {
    ...google,
    secure,
    cookie: secure ? "__Host-google" : "pixea-google",
  };
}

export async function startGoogle() {
  const google = await config();
  if (!google) return;
  const key = randomBytes(32).toString("base64url");
  const nonce = digest(key);
  (await cookies()).set(google.cookie, key, {
    httpOnly: true,
    sameSite: "lax",
    secure: google.secure,
    path: "/",
    maxAge: 600,
  });
  return nonce;
}

export async function finishGoogle(credential: string, path: string) {
  const google = await config();
  if (!google || typeof credential !== "string" || credential.length > 8192)
    return;
  const jar = await cookies();
  const key = jar.get(google.cookie)?.value;
  if (!key) return;
  const result = await jwtVerify(credential, keys, {
    algorithms: ["RS256"],
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: google.client,
    requiredClaims: ["exp", "iat", "sub", "nonce"],
    maxTokenAge: "5m",
  }).catch(() => null);
  const token = result?.payload;
  if (
    !token ||
    token.nonce !== digest(key) ||
    token.aud !== google.client ||
    (token.azp && token.azp !== google.client)
  )
    return;
  const identity = claims.safeParse(token).data;
  if (!identity || (!identity.email.endsWith("@gmail.com") && !identity.hd))
    return;
  if (!(await consumeChallenge(token.nonce))) return;
  jar.delete({ name: google.cookie, secure: google.secure, path: "/" });

  const { email, sub } = identity;
  const locale = await getLocale();
  const customer = await googleCustomer(
    { email, sub },
    locale === "en" ? "en" : "sk",
  );
  if (!customer) return;
  const target = destination(path, locale);
  if (customer.confirm) {
    await signIn("resend", { email, redirect: false, redirectTo: target });
    await pendingGoogleLink({ email, sub }, customer.confirm, google.secure);
    return (
      `/${locale}/auth/verify?` +
      new URLSearchParams({ redirect: target, google: "1" })
    );
  }
  if (!customer.id) return;
  const session = await createSession({
    userId: customer.id,
    sessionToken: crypto.randomUUID(),
    expires: new Date(Date.now() + sessionAge * 1000),
  });
  jar.delete("email");
  jar.set(
    google.secure ? "__Secure-authjs.session-token" : "authjs.session-token",
    session.sessionToken,
    {
      expires: session.expires,
      httpOnly: true,
      secure: google.secure,
      path: "/",
      sameSite: "lax",
    },
  );
  return target;
}
