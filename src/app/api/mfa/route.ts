import { z } from "zod";
import { studioSite } from "@/studios/hosts";
import { account, commit, type Account, type Factor } from "@/mfa/account";
import { type Method } from "@/mfa/policy";
import { digest, newTotp, open, seal, step } from "@/mfa/secrets";
import { passkeyOptions, validatePasskey } from "@/mfa/passkeys";
import { withinLimit } from "@/mfa/limit";

const input = z.object({
  action: z.enum(["status", "begin", "finish", "remove", "codes"]),
  method: z.enum(["totp", "passkey", "recovery"]).optional(),
  add: z.boolean().default(false),
  id: z.string().max(2048).optional(),
  code: z.string().max(40).optional(),
  credential: z
    .object({ id: z.string().max(2048) })
    .passthrough()
    .optional(),
});
type Input = z.infer<typeof input>;
const invalid = { error: "invalid" };
const limited = { error: "limited" };

function reply(data: unknown, status = 200) {
  return Response.json(data ?? invalid, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request) {
  const origin = new URL(request.url);
  const { host, root, protocol } = studioSite(
    origin.host,
    process.env.PIXEA_ENVIRONMENT,
    process.env.AUTH_URL,
  );
  if (
    host !== root ||
    origin.protocol + "//" !== protocol ||
    request.headers.get("origin") !== origin.origin ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    Number(request.headers.get("content-length")) > 32768
  )
    return reply(invalid, 403);
  try {
    const raw = await request.text();
    const data = raw.length <= 32768 && input.safeParse(JSON.parse(raw)).data;
    if (!data) return reply(invalid, 400);
    const a = await account(origin.protocol === "https:");
    if (!a) return reply({ error: "expired" }, 401);
    if (
      ((a.pending && !a.status.fresh) || !a.status.enrolled) &&
      (!a.login.signedInAt || a.login.signedInAt <= Date.now() - 600_000)
    )
      return reply({ error: "expired" }, 401);
    if (data.action === "status") return reply(a.status);
    return reply(await perform(a, origin, data));
  } catch {
    // Never log provider responses, credential material or setup secrets.
    return reply({ error: "unavailable" }, 400);
  }
}

async function perform(a: Account, origin: URL, data: Input) {
  const { status, login, db, token, factors } = a;
  const { id, email } = login;
  const { action, add, method, credential } = data;
  const now = Date.now();
  const guard =
    "EXISTS(SELECT 1 FROM session WHERE sessionToken=? AND userId=? AND expires>?)";
  const args = [token, id, now];
  if ((add || action === "remove" || action === "codes") && !status.fresh)
    return { error: "reauth" };
  if (action === "remove" || action === "codes") {
    if (a.pending || !status.enrolled || !login.mfaMethod) return invalid;
    if (action === "codes")
      return commit(
        a,
        db
          .prepare(
            "UPDATE session SET mfaAt=? WHERE sessionToken=? AND userId=? AND expires>?",
          )
          .bind(now, ...args),
        login.mfaMethod,
        true,
        true,
      );
    const left = factors.filter((f) => f.id !== data.id);
    if (
      !data.id ||
      left.length === factors.length ||
      (status.admin && !left.length)
    )
      return invalid;
    return commit(
      a,
      db
        .prepare("DELETE FROM mfaFactor WHERE id=? AND userId=? AND " + guard)
        .bind(data.id, id, ...args),
      left.length ? login.mfaMethod : null,
      true,
    );
  }
  if (!method) return invalid;
  const code = (data.code ?? "").replace(/[-\s]/g, "").toUpperCase();
  if (action === "finish" && !(await withinLimit("attempt:" + id, 8, 600)))
    return limited;
  if (method === "recovery") {
    if (
      add ||
      action !== "finish" ||
      !status.enrolled ||
      !/^[0-9A-F]{20}$/.test(code)
    )
      return invalid;
    return commit(
      a,
      db
        .prepare(
          "DELETE FROM mfaRecovery WHERE userId=? AND digest=? AND " + guard,
        )
        .bind(id, digest(id + ":" + code), ...args),
      "recovery",
    );
  }
  const matches = factors.filter((f) => f.kind === method);
  if (
    add
      ? method === "passkey"
        ? matches.length >= 8
        : matches.length > 0
      : !matches.length
  )
    return invalid;
  const purpose = (add ? "add:" : "check:") + method;
  const context = token + ":" + purpose + ":" + origin.origin;
  const current = matches[0];
  if (action === "begin") {
    if (!(await withinLimit("begin:" + id, 24, 600))) return limited;
    async function save(value: string) {
      await db.batch([
        db.prepare("DELETE FROM mfaChallenge WHERE expires<=?").bind(now),
        db
          .prepare(
            "INSERT OR REPLACE INTO mfaChallenge(token,purpose,value,expires) VALUES (?,?,?,?)",
          )
          .bind(token, purpose, seal(context, value), now + 300000),
      ]);
    }
    if (method === "passkey") {
      const options = await passkeyOptions(origin, add, { id, email }, matches);
      await save(options.challenge);
      return { options };
    }
    if (add) {
      const totp = newTotp(email);
      await save(totp.secret.base32);
      return { uri: totp.toString(), secret: totp.secret.base32 };
    }
    return invalid;
  }
  async function insert(
    kind: Method,
    value: string,
    counter = 0,
    key = kind + ":" + id,
  ) {
    return commit(
      a,
      db
        .prepare(
          `INSERT INTO mfaFactor(id,userId,kind,value,counter,created)
      SELECT ?,?,?,?,?,? WHERE ${guard}`,
        )
        .bind(
          key,
          id,
          kind,
          kind === "passkey" ? value : seal(key, value),
          counter,
          now,
          ...args,
        ),
      kind,
      true,
      !status.enrolled,
    );
  }
  function advance(f: Factor, counter: number) {
    return commit(
      a,
      db
        .prepare(
          "UPDATE mfaFactor SET counter=? WHERE userId=? AND id=? AND counter=? AND " +
            guard,
        )
        .bind(counter, id, f.id, f.counter, ...args),
      f.kind,
    );
  }
  if (method !== "passkey" && !/^\d{6}$/.test(code)) return invalid;
  if (method === "totp" && !add) {
    const counter = step(open(current.id, current.value), code, now);
    return counter > current.counter ? advance(current, counter) : invalid;
  }
  // WebAuthn challenges are single use even on failure. Allow correcting
  // a mistyped setup code until expiry or the account attempt limit.
  const challenge = await db
    .prepare(
      method === "passkey"
        ? "DELETE FROM mfaChallenge WHERE token=? AND purpose=? AND expires>? RETURNING value"
        : "SELECT value FROM mfaChallenge WHERE token=? AND purpose=? AND expires>?",
    )
    .bind(token, purpose, now)
    .first<string>("value");
  if (!challenge) return { error: "challenge" };
  const value = open(context, challenge);
  if (method === "totp") {
    const counter = step(value, code, now);
    return counter >= 0 ? insert(method, value, counter) : invalid;
  }
  const key = matches.find((f) => f.id === credential?.id);
  if (!credential || (!add && !key)) return invalid;
  const verified = await validatePasskey(origin, value, credential, key);
  if (!verified) return invalid;
  return key
    ? advance(key, verified.counter)
    : insert(method, verified.value, verified.counter, verified.id);
}
