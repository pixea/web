import { assignedRoles } from "../lib/acl";
import { adminAccess } from "./permissions.ts";
import { and, eq, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { decode, encode } from "next-auth/jwt";
import getDb from "@/db";
import { accounts, users, verificationTokens } from "./schema";

type Identity = { email: string; sub: string };
const proof = "pixea-google-link";
export const googleLinkCookie = () =>
  process.env.AUTH_URL?.startsWith("https:") ? "__Host-" + proof : proof;
const challenge = "google-nonce";

export async function consumeChallenge(nonce: string) {
  const db = getDb();
  const [, used] = await db.batch([
    db
      .delete(verificationTokens)
      .where(
        and(
          eq(verificationTokens.identifier, challenge),
          lt(verificationTokens.expires, new Date()),
        ),
      ),
    db
      .insert(verificationTokens)
      .values({
        identifier: challenge,
        token: nonce,
        expires: new Date(Date.now() + 600_000),
      })
      .onConflictDoNothing()
      .returning({ nonce: verificationTokens.token }),
  ]);
  return used.length === 1;
}

export async function googleUser(
  { email, sub }: Identity,
  reminderLocale: "sk" | "en",
) {
  const db = getDb();
  const linked = await db
    .select({
      id: users.id,
      email: users.email,
      verified: users.emailVerified,
    })
    .from(accounts)
    .innerJoin(users, eq(users.id, accounts.userId))
    .where(
      and(eq(accounts.provider, "google"), eq(accounts.providerAccountId, sub)),
    )
    .get();
  if (linked)
    return linked.email === email && linked.verified ? { id: linked.id } : null;

  const existing = await db
    .select({
      id: users.id,
      role: users.role,
      roles: users.roles,
      verified: users.emailVerified,
      subject: accounts.providerAccountId,
    })
    .from(users)
    .leftJoin(
      accounts,
      and(eq(accounts.userId, users.id), eq(accounts.provider, "google")),
    )
    .where(eq(users.email, email))
    .get();
  if (existing) {
    if (existing.subject) return null;
    // Staff must already have verified their Pixea address before linking.
    if (
      assignedRoles(existing.roles, existing.role).includes("admin") &&
      !existing.verified
    )
      return null;
    return { confirm: existing.id };
  }

  const id = crypto.randomUUID();
  await db.batch([
    db.insert(users).values({
      id,
      email,
      roles: ["customer"],
      emailVerified: new Date(),
      reminderLocale,
    }),
    db.insert(accounts).values({
      userId: id,
      type: "oidc",
      provider: "google",
      providerAccountId: sub,
    }),
  ]);
  return { id };
}

export async function pendingGoogleLink(
  identity: Identity,
  id: string,
  secure: boolean,
) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Missing secret");
  const maxAge = 600;
  const token = await encode({
    token: { ...identity, id },
    salt: proof,
    secret,
    maxAge,
  });
  (await cookies()).set(googleLinkCookie(), token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function linkAfterCode(id: string, email: string) {
  const jar = await cookies();
  const name = googleLinkCookie();
  const token = jar.get(name)?.value;
  const secret = process.env.AUTH_SECRET;
  if (!token || !secret) return;
  jar.delete({ name, path: "/", secure: name.startsWith("__Host-") });
  const identity = await decode({ token, secret, salt: proof }).catch(
    () => null,
  );
  if (!identity?.sub || identity.id !== id || identity.email !== email) return;

  await getDb()
    .$client.prepare(
      `INSERT INTO account (userId, type, provider, providerAccountId)
     SELECT id, 'oidc', 'google', ? FROM user
     WHERE id=? AND email=? AND (NOT ${adminAccess} OR emailVerified>0)
     AND NOT EXISTS (SELECT 1 FROM account WHERE provider='google' AND userId=?)
     ON CONFLICT DO NOTHING`,
    )
    .bind(identity.sub, id, email, id)
    .run();
}
