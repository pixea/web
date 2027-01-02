import { cookies } from "next/headers";
import getDb from "@/db";
import { adminAssigned } from "@/db/permissions";
import { finishSignIn } from "@/db/sign-in";
import { type mfaFactors } from "@/db/schema";
import { type Proof, type Status, isProof } from "./policy";
import { digest, recoveryCodes } from "./secrets";

export type Factor = typeof mfaFactors.$inferSelect;
type Login = {
  id: string;
  email: string;
  admin: number;
  signedInAt: number | null;
  expires: number;
  mfaAt: number | null;
  mfaMethod: Proof | null;
};
const recent = (at: number | null) => !!at && at > Date.now() - 600_000;

export async function account(secure: boolean) {
  const name = secure
    ? "__Secure-authjs.session-token"
    : "authjs.session-token";
  const token = (await cookies()).get(name)?.value;
  if (!token) return;
  const db = getDb().$client;
  const login = await db
    .prepare(
      `SELECT user.id,user.email,${adminAssigned} AS admin,
      s.signedInAt,s.expires,s.mfaAt,s.mfaMethod FROM session s JOIN user ON user.id=s.userId
      WHERE s.sessionToken=? AND s.expires>? AND user.emailVerified IS NOT NULL AND user.email IS NOT NULL`,
    )
    .bind(token, Date.now())
    .first<Login>();
  if (!login) return;
  const { id, admin, mfaMethod, mfaAt, signedInAt } = login;
  const factors = (
    await db
      .prepare("SELECT * FROM mfaFactor WHERE userId=? ORDER BY created")
      .bind(id)
      .all<Factor>()
  ).results;
  const enrolled = factors.length > 0;
  const pending = (!!admin || enrolled) && !isProof(mfaMethod);
  const fresh = enrolled
    ? isProof(mfaMethod) && recent(mfaAt)
    : recent(signedInAt);
  const remaining = await db
    .prepare("SELECT count(*) n FROM mfaRecovery WHERE userId=?")
    .bind(id)
    .first<number>("n");
  const status: Status = {
    admin: !!admin,
    fresh,
    enrolled,
    remaining: remaining ?? 0,
    factors: factors.map(({ kind, id: factorId, created }) => ({
      kind,
      id: factorId,
      created,
    })),
  };
  return { login, db, token, secure, name, factors, status, pending };
}
export type Account = NonNullable<Awaited<ReturnType<typeof account>>>;

// Rotate the cookie on every successful proof. All dependent writes require
// the newly issued token, so a failed counter, stale session or used recovery
// code cannot grant access, alter other sessions or regenerate codes.
export async function commit(
  a: Account,
  change: D1PreparedStatement,
  proof: Proof | null,
  settings = false,
  codes = false,
) {
  const { login, db, token, pending, name, secure } = a;
  const { id, expires, signedInAt, email } = login;
  const next = crypto.randomUUID();
  const live =
    "EXISTS(SELECT 1 FROM session WHERE sessionToken=? AND userId=?)";
  const statements = [
    change,
    db
      .prepare(
        `UPDATE session SET sessionToken=?,mfaAt=?,mfaMethod=?
      WHERE sessionToken=? AND userId=? AND expires>? AND changes()=1`,
      )
      .bind(next, proof ? Date.now() : null, proof, token, id, Date.now()),
    db.prepare("DELETE FROM mfaChallenge WHERE token=?").bind(next),
    db
      .prepare("DELETE FROM mfaLimit WHERE bucket=? AND " + live)
      .bind(digest("attempt:" + id), next, id),
  ];
  if (settings || proof === "recovery")
    statements.push(
      db
        .prepare(
          "DELETE FROM session WHERE userId=? AND sessionToken<>? AND " + live,
        )
        .bind(id, next, next, id),
      db
        .prepare("DELETE FROM mcpGrant WHERE principal=? AND " + live)
        .bind("u:" + id, next, id),
    );
  const backup = codes ? recoveryCodes() : undefined;
  if (codes || !proof)
    statements.push(
      db
        .prepare("DELETE FROM mfaRecovery WHERE userId=? AND " + live)
        .bind(id, next, id),
    );
  for (const code of backup ?? [])
    statements.push(
      db
        .prepare(
          "INSERT INTO mfaRecovery (userId,digest) SELECT ?,? WHERE " + live,
        )
        .bind(id, digest(id + ":" + code.replaceAll("-", "")), next, id),
    );
  const [, result] = await db.batch(statements);
  if (!result.meta.changes) return;
  (await cookies()).set(name, next, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    expires: new Date(expires),
  });
  if (pending && signedInAt && proof) {
    await finishSignIn(
      {
        userId: id,
        sessionToken: next,
        expires: new Date(expires),
        signedInAt,
      },
      email,
      true,
    );
  }
  return { ok: true, backup };
}
