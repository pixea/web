// Imported exclusively by the persistent dev preview Worker.
import { adminAccess } from "../src/db/permissions.ts";
import { createHmac } from "node:crypto";
import { toolbar } from "./toolbar.mjs";

const origin = "https://dev.pixea.sk";
const path = "/_pixea/testing";
const auth = "__Secure-authjs.session-token";
const selection = "__Host-pixea-test";
const roles = ["admin", "photographer", "customer", "client"];
const routes = {
  en: ["orders", "gallery/manage", "auth?tab=orders", "gallery", "", "auth"],
  sk: [
    "objednavky",
    "galeria/sprava",
    "auth?tab=orders",
    "galeria",
    "",
    "auth",
  ],
};
const options = "; Path=/; Secure; HttpOnly; SameSite=Lax";
const noCache = { "Cache-Control": "private, no-store" };
const denied = () => new Response(null, { status: 404, headers: noCache });

function digest(secret, ...parts) {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["pixea-dev-v1", ...parts]))
    .digest("hex");
}
function uuid(hex) {
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    "4" + hex.slice(13, 16),
    "a" + hex.slice(17, 20),
    hex.slice(20, 32),
  ].join("-");
}

async function provision(env, scope) {
  const { DB: db } = env;
  const ids = roles.map((role) => uuid(digest(scope, role)));
  const statements = roles.map((role, i) =>
    db
      .prepare(
        "INSERT INTO user(id,email,emailVerified,name,role,reminderLocale) VALUES(?,?,?,?,?,NULL) ON CONFLICT(id) DO NOTHING",
      )
      .bind(
        ids[i],
        role + "-" + ids[i] + "@personas.example.invalid",
        Date.now(),
        "Test · " + role,
        i === 0 ? "admin" : "customer",
      ),
  );
  statements.push(
    db
      .prepare(
        "INSERT INTO photographer(userId,enabled,name) VALUES(?,1,'Test Studio') ON CONFLICT(userId) DO NOTHING",
      )
      .bind(ids[1]),
  );
  await db.batch(statements);
  return ids;
}

// Only the test photographer's own sample gallery is invited automatically.
// Use the normal invitation redemption flow, including expiry and revocation.
async function sample(env, owner, scope) {
  const id = uuid(digest(scope, "gallery"));
  const db = env.DB;
  const read = () =>
    db
      .prepare(
        "SELECT share,host,expiresAt FROM gallery WHERE id=? AND photographerId=?",
      )
      .bind(id, owner)
      .first();
  let row = await read();
  if (!row) {
    const inserts = [
      db
        .prepare(
          "INSERT INTO gallery(id,photographerId,title,share,host,expiresAt) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
        )
        .bind(
          id,
          owner,
          "Pixea · Sample gallery",
          crypto.randomUUID(),
          "dev.pixea.sk",
          Date.now() + 30 * 86400000,
        ),
    ];
    for (const name of ["family.jpg", "design/butterfly.jpg"]) {
      const photo = uuid(digest(scope, name));
      const file = await env.ASSETS.fetch(new Request(origin + "/" + name));
      if (
        !file.ok ||
        !file.headers.get("Content-Type")?.startsWith("image/jpeg")
      )
        throw Error("Missing sample image");
      const bytes = await file.arrayBuffer();
      await env.PHOTOS.put("gallery/" + id + "/" + photo, bytes, {
        httpMetadata: { contentType: "image/jpeg" },
      });
      inserts.push(
        db
          .prepare(
            "INSERT INTO galleryPhoto(id,galleryId,name,size,ready) VALUES(?,?,?,?,1) ON CONFLICT(id) DO NOTHING",
          )
          .bind(photo, id, name.split("/").pop(), bytes.byteLength),
      );
    }
    await db.batch(inserts);
    row = await read();
  }
  if (
    !row?.share ||
    row.host !== "dev.pixea.sk" ||
    (row.expiresAt !== null && row.expiresAt <= Date.now())
  )
    return "";
  return (
    "#" +
    id +
    "." +
    createHmac("sha256", env.AUTH_SECRET)
      .update(id + "." + row.host + "." + row.share)
      .digest("base64url")
  );
}

export async function withPersonas(request, env, next) {
  const url = new URL(request.url);
  const endpoint = url.pathname === path;
  if (
    url.origin !== origin ||
    env.PIXEA_ENVIRONMENT !== "preview" ||
    !env.AUTH_SECRET ||
    env.AUTH_RESEND_KEY ||
    env.PIXEA_INVOICES ||
    env.PIXEA_FIO_TOKEN ||
    env.PACKETA_API_KEY ||
    env.PACKETA_API_PASSWORD ||
    env.PIXEA_VERTECO_CLIENT_SECRET
  )
    return endpoint ? denied() : next(request);
  const pairs = (request.headers.get("cookie") || "")
    .split(/;\s*/)
    .filter(Boolean);
  const get = (name) =>
    pairs.find((p) => p.startsWith(name + "="))?.slice(name.length + 1);
  const token = get(auth);
  const state = get(selection);
  const document =
    request.method === "GET" &&
    request.headers.get("accept")?.includes("text/html");
  if (!endpoint && !state && !document) return next(request);
  const operator =
    token &&
    (await env.DB.prepare(
      `SELECT user.id,session.expires FROM session JOIN user ON user.id=session.userId WHERE sessionToken=? AND expires>? AND ${adminAccess} AND emailVerified IS NOT NULL AND email NOT LIKE '%@personas.example.invalid'`,
    )
      .bind(token, Date.now())
      .first());
  const [mode = "self", generation = "initial", proof] =
    state?.split(".") ?? [];
  const sign = (role, version) => digest(env.AUTH_SECRET, token, role, version);
  if (!operator || (state && proof !== sign(mode, generation))) {
    if (endpoint) return denied();
    if (!state) return next(request);
    const res = new Response("Test session ended. Reload to continue.", {
      status: 409,
      headers: noCache,
    });
    res.headers.append("Set-Cookie", selection + "=" + options + "; Max-Age=0");
    return res;
  }
  const scope = digest(env.AUTH_SECRET, operator.id, generation);
  const internal = (role) =>
    digest(env.AUTH_SECRET, "session", token, scope, role);
  if (endpoint) {
    if (
      request.method === "GET" &&
      [null, "script"].includes(request.headers.get("sec-fetch-dest"))
    )
      return new Response(
        "(" + toolbar.toString() + ")(" + JSON.stringify(mode) + ")",
        {
          headers: {
            ...noCache,
            "Content-Type": "text/javascript",
            "Cross-Origin-Resource-Policy": "same-origin",
          },
        },
      );
    if (
      request.method !== "POST" ||
      request.headers.get("origin") !== origin ||
      ![null, "same-origin"].includes(request.headers.get("sec-fetch-site"))
    )
      return denied();
    if (
      request.headers.get("content-type")?.split(";")[0] !==
      "application/x-www-form-urlencoded"
    )
      return denied();
    const form = await request.formData();
    const choice = form.get("role");
    const lang = form.get("lang") === "sk" ? "sk" : "en";
    const index = [...roles, "guest", "self"].indexOf(choice);
    if (index < 0) return denied();
    const version =
      form.get("fresh") === "yes" ? crypto.randomUUID() : generation;
    const workspace = digest(env.AUTH_SECRET, operator.id, version);
    let target =
      "/" + lang + (choice === "guest" ? "" : "/" + routes[lang][index]);
    const batch = [];
    if (roles.includes(mode))
      batch.push(
        env.DB.prepare("DELETE FROM session WHERE sessionToken=?").bind(
          internal(mode),
        ),
      );
    if (index < 4) {
      const ids = await provision(env, workspace);
      if (index === 1 || index === 3) {
        const fragment = await sample(env, ids[1], workspace);
        if (index === 3)
          target = fragment ? target + fragment : "/" + lang + "/auth";
      }
      batch.push(
        env.DB.prepare(
          "INSERT OR REPLACE INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
        ).bind(
          digest(env.AUTH_SECRET, "session", token, workspace, choice),
          ids[index],
          operator.expires,
        ),
      );
    }
    if (batch.length) await env.DB.batch(batch);
    const headers = new Headers({ ...noCache, Location: target });
    headers.append(
      "Set-Cookie",
      selection +
        "=" +
        [choice, version, sign(choice, version)].join(".") +
        options +
        "; Max-Age=2592000",
    );
    for (const pair of pairs) {
      const key = pair.split("=")[0];
      if (/^(cartId|pixea-cart|email|gallery-[a-f0-9-]+)$/.test(key))
        headers.append("Set-Cookie", key + "=" + options + "; Max-Age=0");
    }
    return new Response(null, { status: 303, headers });
  }
  const testing = mode !== "self";
  if (testing) {
    const headers = new Headers(request.headers);
    headers.set("Host", url.host);
    headers.set("X-Forwarded-Proto", url.protocol.slice(0, -1));
    const clean = pairs.filter(
      (p) => !p.startsWith(auth) && !p.startsWith(selection + "="),
    );
    if (mode !== "guest") clean.push(auth + "=" + internal(mode));
    headers.set("Cookie", clean.join("; "));
    request = new Request(request, { headers });
  }
  const response = await next(request);
  const result = new Response(response.body, response);
  result.headers.set("Cache-Control", noCache["Cache-Control"]);
  const cookies = result.headers.getSetCookie();
  if (cookies.some((c) => c.startsWith(auth + "="))) {
    result.headers.delete("Set-Cookie");
    for (const c of cookies) {
      if (testing && c.startsWith(auth + "=" + internal(mode))) continue;
      if (testing && c.startsWith(auth + "=")) {
        await env.DB.prepare("DELETE FROM session WHERE sessionToken=?")
          .bind(token)
          .run();
      }
      if (c.startsWith(auth + "="))
        result.headers.append(
          "Set-Cookie",
          selection + "=" + options + "; Max-Age=0",
        );
      result.headers.append("Set-Cookie", c);
    }
  }
  if (!document || !result.headers.get("content-type")?.includes("text/html"))
    return result;
  return new HTMLRewriter()
    .on("head", {
      element(head) {
        head.append('<script defer src="/_pixea/testing"></script>', {
          html: true,
        });
      },
    })
    .transform(result);
}
