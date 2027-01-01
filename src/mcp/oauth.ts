import { can } from "@/lib/acl";
import { liveMcp } from "../../mcp/paths.mjs";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Session } from "next-auth";
import getDb from "@/db";
import { users } from "@/db/schema";
import { readRoles } from "@/db/roles";
import { approvedPhotographer } from "@/studios/gallery-list";

export const servers = {
  customer: "Pixea Customer",
  professionals: "Pixea Professionals",
  staff: "Pixea Back Office",
} as const;
export type Audience = keyof typeof servers;
export const valid = (s: string): s is Audience => Object.hasOwn(servers, s);
export type Grant = {
  id: string;
  server: Audience;
  origin: string;
  client: string;
  callback: string;
  principal: string;
  identity: string;
  expires: number;
  created: number;
};
export const db = () => getDb().$client;
export const random = () => randomBytes(32).toString("base64url");
export const hash = (s: string) =>
  createHash("sha256").update(s).digest("base64url");
export const sign = (s: string) =>
  createHmac("sha256", process.env.AUTH_SECRET!)
    .update("pixea-mcp-v1:" + s)
    .digest("base64url");
export const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
export const json = (
  data: unknown,
  status = 200,
  extra: Record<string, string> = {},
) => Response.json(data, { status, headers: { ...headers, ...extra } });
export function enabled(url: URL) {
  if (liveMcp(url.origin, process.env)) return true;
  if (process.env.PIXEA_ENVIRONMENT === "preview")
    return url.origin === "https://dev.pixea.sk";
  return (
    process.env.PIXEA_ENVIRONMENT === "test" &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url.origin)
  );
}
export function discovery(
  origin: string,
  server: Audience,
  protectedResource: boolean,
) {
  const issuer = origin + "/mcp/" + server;
  const scopes_supported = ["pixea." + server];
  return json(
    protectedResource
      ? {
          resource: issuer,
          resource_name: servers[server],
          authorization_servers: [issuer],
          scopes_supported,
          bearer_methods_supported: ["header"],
        }
      : {
          issuer,
          authorization_endpoint: origin + "/api/connections?server=" + server,
          token_endpoint: issuer + "/token",
          registration_endpoint: issuer + "/register",
          revocation_endpoint: issuer + "/revoke",
          authorization_response_iss_parameter_supported: true,
          grant_types_supported: ["authorization_code", "refresh_token"],
          response_types_supported: ["code"],
          token_endpoint_auth_methods_supported: ["none"],
          code_challenge_methods_supported: ["S256"],
          scopes_supported,
        },
  );
}
const chat = "https://chatgpt.com/connector_platform_oauth_redirect";
function callback(s: string) {
  return (
    s === chat ||
    /^https:\/\/chatgpt\.com\/connector\/oauth\/[a-zA-Z0-9_-]+$/.test(s) ||
    /^https:\/\/oauth-redirect(?:-test|-sandbox)?\.googleusercontent\.com\/[ar]\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(
      s,
    ) ||
    (process.env.PIXEA_ENVIRONMENT === "test" &&
      s === "http://127.0.0.1:3939/callback")
  );
}
function clientId(issuer: string, uris: string[]) {
  const value = Buffer.from(JSON.stringify(uris)).toString("base64url");
  return value + "." + sign(issuer + "|" + value);
}
export function registration(
  issuer: string,
  body: { redirect_uris?: unknown },
) {
  const uris = body?.redirect_uris;
  if (
    !Array.isArray(uris) ||
    !uris.length ||
    // Gemini can register both /r/ and /a/ on all three Google hosts.
    uris.length > 6 ||
    !uris.every((s) => typeof s === "string" && s.length < 300 && callback(s))
  )
    return json({ error: "invalid_redirect_uri" }, 400);
  return json(
    {
      client_id: clientId(issuer, uris),
      redirect_uris: uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    201,
  );
}
export function authorization(url: URL, server: Audience) {
  const q = url.searchParams;
  const issuer = url.origin + "/mcp/" + server;
  const callbackUri = q.get("redirect_uri") || "";
  const client = q.get("client_id") || "";
  const challenge = q.get("code_challenge") || "";
  if (
    !callback(callbackUri) ||
    q.get("response_type") !== "code" ||
    q.get("code_challenge_method") !== "S256" ||
    !/^[-\w]{43}$/.test(challenge) ||
    q.getAll("resource").some((r) => r !== issuer) ||
    q
      .get("scope")
      ?.split(" ")
      .some((s) => s && s !== "pixea." + server && s !== "offline_access") ||
    !q.get("state") ||
    url.search.length > 6500
  )
    return;
  if (
    client !== "https://chatgpt.com/oauth/client.json" ||
    callbackUri !== chat
  ) {
    try {
      const uris = JSON.parse(
        Buffer.from(client.split(".")[0], "base64url").toString(),
      );
      if (
        !Array.isArray(uris) ||
        !uris.includes(callbackUri) ||
        clientId(issuer, uris) !== client
      )
        return;
    } catch {
      return;
    }
  }
  return { callbackUri, client, challenge, state: q.get("state")!, issuer };
}
// Storefront Access controls who can open the browser. The independent beta
// list is keyed to the verified Pixea login, even if the two emails differ.
export async function betaMember(user?: Session["user"]) {
  if (!user?.verified || !user.id || !user.email) return false;
  return !!(await db()
    .prepare("SELECT 1 FROM mcpBeta WHERE userId=? AND email=?")
    .bind(user.id, user.email)
    .first());
}

// Apply this in the same statement that reads or rotates a production grant.
// Legacy and guest grants have no membership. Removing a member cascades to
// their grants, reviews and drafts, including outstanding authorization codes.
export function betaGrantFilter(origin: string) {
  return liveMcp(origin, process.env)
    ? ` AND EXISTS (
        SELECT 1 FROM mcpBeta b JOIN user u ON u.id=b.userId
        WHERE b.userId=mcpGrant.betaUserId AND mcpGrant.principal='u:'||b.userId
          AND u.emailVerified IS NOT NULL AND u.email=b.email
      )`
    : "";
}

export function principal(user?: Session["user"], guest?: string) {
  if (user?.verified && user.id && user.email)
    return { principal: "u:" + user.id, identity: sign(user.email) };
  if (!user && guest) return { principal: "g:" + guest, identity: sign(guest) };
}
export async function allowed(server: Audience, user?: Session["user"]) {
  if (server === "customer") return !user || user.verified;
  if (!user?.verified || !user.id) return false;
  return server === "staff"
    ? can(user, "backOffice")
    : !!(await approvedPhotographer(getDb(), user));
}
export async function identity(grant: Grant) {
  if (grant.expires <= Date.now()) return;
  const id = grant.principal.slice(2);
  if (grant.principal.startsWith("g:")) {
    if (grant.server === "customer" && grant.identity === sign(id))
      return { session: null, guest: id, guestConnection: grant.id };
    return;
  }
  const user = await getDb().query.users.findFirst({
    columns: {
      id: true,
      role: true,
      roles: true,
      email: true,
      emailVerified: true,
      phone: true,
      name: true,
      address: true,
      company: true,
      companyId: true,
      taxId: true,
      vatId: true,
      image: true,
    },
    where: eq(users.id, id),
  });
  if (
    !user?.emailVerified ||
    !user.email ||
    sign(user.email) !== grant.identity
  )
    return;
  const roles = await readRoles(getDb(), user);
  const session: Session = {
    expires: new Date(grant.expires).toISOString(),
    user: {
      ...user,
      verified: true,
      roles: roles.filter(
        (role) =>
          role === "customer" ||
          (grant.server === "staff" && role === "admin") ||
          (grant.server === "professionals" && role === "photographer"),
      ),
      company: user.company ?? undefined,
      companyId: user.companyId ?? undefined,
      phone: user.phone ?? undefined,
      taxId: user.taxId ?? undefined,
      vatId: user.vatId ?? undefined,
      address: user.address ?? undefined,
    },
  };
  if (await allowed(grant.server, session.user)) return { session };
}
export async function issue(
  url: URL,
  server: Audience,
  who: NonNullable<ReturnType<typeof principal>>,
  ok: boolean,
) {
  const a = authorization(url, server)!;
  const redirect = new URL(a.callbackUri);
  redirect.searchParams.set("state", a.state);
  redirect.searchParams.set("iss", a.issuer);
  if (ok) {
    const code = random(),
      now = Date.now();
    const d = db();
    const live = liveMcp(url.origin, process.env);
    if (live && !who.principal.startsWith("u:"))
      return json({ error: "access_denied" }, 403);
    const results = await d.batch([
      d.prepare("DELETE FROM mcpReview WHERE expires<=?").bind(now),
      d.prepare("DELETE FROM mcpGrant WHERE expires<=?").bind(now),
      d
        .prepare(
          "INSERT INTO mcpGrant(id,server,origin,client,callback,challenge,principal,identity,created,expires,code" +
            (live
              ? ",betaUserId) SELECT ?,?,?,?,?,?,?,?,?,?,?,b.userId FROM mcpBeta b JOIN user u ON u.id=b.userId WHERE b.userId=? AND u.email=b.email AND u.emailVerified IS NOT NULL"
              : ") VALUES(?,?,?,?,?,?,?,?,?,?,?)"),
        )
        .bind(
          random(),
          server,
          url.origin,
          a.client,
          a.callbackUri,
          a.challenge,
          who.principal,
          who.identity,
          now,
          now + 120000,
          hash(code),
          ...(live ? [who.principal.slice(2)] : []),
        ),
    ]);
    if (!results[2].meta.changes) return json({ error: "access_denied" }, 403);
    redirect.searchParams.set("code", code);
  } else redirect.searchParams.set("error", "access_denied");
  return new Response(null, {
    status: 303,
    headers: { ...headers, Location: redirect.href },
  });
}
export async function exchange(
  origin: string,
  server: Audience,
  p: URLSearchParams,
  revoke: boolean,
) {
  const client = p.get("client_id") || "";
  if (revoke) {
    const value = hash(p.get("token") || "");
    await db()
      .prepare(
        "DELETE FROM mcpGrant WHERE server=? AND origin=? AND (access=? OR refresh=?)",
      )
      .bind(server, origin, value, value)
      .run();
    return new Response(null, { headers });
  }
  const code = p.get("grant_type") === "authorization_code";
  const bad = () => json({ error: "invalid_grant" }, 400);
  if (!code && p.get("grant_type") !== "refresh_token") return bad();
  if (p.getAll("resource").some((r) => r !== origin + "/mcp/" + server))
    return json({ error: "invalid_target" }, 400);
  const verifier = p.get("code_verifier") || "";
  if (code && !/^[\w.~-]{43,128}$/.test(verifier)) return bad();
  const now = Date.now(),
    access_token = random(),
    refresh_token = random();
  const match = code ? "code=? AND challenge=? AND callback=?" : "refresh=?";
  const params = code
    ? [hash(p.get("code") || ""), hash(verifier), p.get("redirect_uri") || ""]
    : [hash(p.get("refresh_token") || "")];
  const result = await db()
    .prepare(
      "UPDATE mcpGrant SET code=NULL, access=?, refresh=?, until=?, expires=created+? WHERE server=? AND origin=? AND client=? AND expires>? AND " +
        match +
        betaGrantFilter(origin) +
        " RETURNING id",
    )
    .bind(
      hash(access_token),
      hash(refresh_token),
      now + 900000,
      liveMcp(origin, process.env) ? 86400000 : 604800000,
      server,
      origin,
      client,
      now,
      ...params,
    )
    .first();
  return result
    ? json({
        access_token,
        refresh_token,
        expires_in: 900,
        token_type: "Bearer",
        scope: "pixea." + server,
      })
    : bad();
}
export async function authenticate(
  origin: string,
  server: Audience,
  header: string | null,
) {
  const token = header?.match(/^Bearer ([-\w]{43})$/i)?.[1];
  if (!token) return;
  const grant = await db()
    .prepare(
      "SELECT * FROM mcpGrant WHERE access=? AND server=? AND origin=? AND until>?" +
        betaGrantFilter(origin),
    )
    .bind(hash(token), server, origin, Date.now())
    .first<Grant>();
  const actor = grant && (await identity(grant));
  if (actor && grant) return { actor, grant };
}
