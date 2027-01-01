// Self-contained so the same reviewed plan can run inside Cloudflare's
// connector without exporting an API token or service secret to the agent.
export async function runPreview(
  request,
  scenario,
  { accountId, dbFingerprint, name, sha, suite, screenshot },
) {
  if (!/^[a-f0-9]{32}$/.test(accountId))
    throw Error("Set CLOUDFLARE_ACCOUNT_ID");
  const account = "/accounts/" + accountId;
  const worker = "/workers/workers/pixea-production";
  const fingerprint = async (text) => {
    const hash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(text),
    );
    return Array.from(new Uint8Array(hash), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  };
  const bucket = "pixea-photos-preview";
  const objects = "/r2/buckets/" + bucket + "/objects";
  const api = async (path, method = "GET", body, query) => {
    const reply = await request({
      path: account + path,
      method,
      ...(body && { body }),
      ...(query && { query }),
    });
    if (
      !reply.success ||
      reply.result_info?.cursor ||
      reply.result_info?.is_truncated ||
      reply.result_info?.total_pages > 1
    )
      throw Error(method + " " + path + " failed");
    return reply.result;
  };
  if (
    (name !== "dev" && !/^[a-z0-9-]+-[a-f0-9]{10}$/.test(name)) ||
    !/^[a-f0-9]{40}$/.test(sha) ||
    !["smoke", "upload", "batch", "order", "roles"].includes(suite)
  )
    throw Error("Invalid preview request");
  const [apps, parent, previews] = await Promise.all([
    api("/access/apps"),
    api(worker),
    api(worker + "/previews", "GET", undefined, { name, per_page: 100 }),
  ]);
  const matches = apps.filter((a) => a.name === "Pixea branch previews");
  if (
    matches.length !== 1 ||
    !matches[0].id ||
    !parent.id ||
    parent.name !== "pixea-production"
  )
    throw Error("Review Pixea preview resources");
  const access = "/access/apps/" + matches[0].id;
  const app = await api(access);
  const dest = app.destinations?.[0];
  if (
    app.name !== "Pixea branch previews" ||
    app.destinations?.length !== 1 ||
    dest?.type !== "preview_worker" ||
    dest.worker_id !== parent.id ||
    app.domain ||
    app.self_hosted_domains?.length ||
    app.policies?.length !== 1 ||
    app.policies[0].decision !== "allow" ||
    app.policies[0].name !== "Approved Pixea testers"
  )
    throw Error("Review preview Access or wait for the other browser run");
  const preview = previews.find((p) => p.name === name);
  if (!preview?.deployed_on) throw Error("Wait for the branch preview");
  const deployment = await api(
    worker + "/previews/" + preview.id + "/deployments/latest",
  );
  const { annotations, env, urls } = deployment;
  const origin = urls?.find((url) => url.endsWith(".workers.dev"));
  const db = env?.DB?.database_id;
  if (
    annotations?.["workers/repository_url"] !==
      "https://github.com/pixea/web" ||
    annotations?.["workers/tag"] !== sha.slice(0, 7) ||
    !/^https:\/\/[a-f0-9]{8}-pixea-production\.duras\.workers\.dev$/.test(
      origin,
    ) ||
    env?.PIXEA_ENVIRONMENT?.text !== "preview" ||
    !db ||
    (await fingerprint(db)) !== dbFingerprint ||
    env.PHOTOS?.bucket_name !== bucket ||
    env.PHOTOS.jurisdiction ||
    env.AUTH_RESEND_KEY ||
    (suite === "order" &&
      (env.OPENAI_API_KEY?.type !== "secret_text" ||
        env.ORDER_LIMIT?.type !== "ratelimit" ||
        env.ORDER_LIMIT.namespace_id !== "2002")) ||
    env.PIXEA_PREVIEW_RESEND_KEY?.type !== "secret_text"
  )
    throw Error(
      "Wait for the matching Pixea deployment or review preview bindings",
    );

  const sql = async (sql, ...params) => {
    const [result] = await api("/d1/database/" + db + "/query", "POST", {
      sql,
      params,
    });
    if (!result.success) throw Error("Preview fixture query failed");
    return result;
  };
  const cart = crypto.randomUUID();
  const sessions = {};
  const cleanup = [];
  let result;
  try {
    const token = await api("/access/service_tokens", "POST", {
      name: "Pixea browser " + crypto.randomUUID(),
      duration: "10m",
    });
    cleanup.push(() => api("/access/service_tokens/" + token.id, "DELETE"));
    const policy = await api(access + "/policies", "POST", {
      name: token.name,
      precedence: 2,
      decision: "non_identity",
      include: [{ service_token: { token_id: token.id } }],
    });
    cleanup.unshift(() => api(access + "/policies/" + policy.id, "DELETE"));
    if (suite === "roles") {
      for (const [role, roles] of Object.entries({
        customer: ["customer"],
        admin: ["customer", "admin"],
        photographer: ["customer", "photographer"],
        both: ["customer", "photographer", "admin"],
      })) {
        const id = crypto.randomUUID(),
          email = "browser-" + id + "@example.invalid";
        sessions[role] = crypto.randomUUID();
        if (roles.includes("photographer"))
          cleanup.push(() =>
            sql(
              "DELETE FROM photographer WHERE userId IN (SELECT id FROM user WHERE id=? AND email=?)",
              id,
              email,
            ),
          );
        cleanup.push(() =>
          sql("DELETE FROM user WHERE id=? AND email=?", id, email),
        );
        await sql(
          "INSERT INTO user(id,email,name,roles,emailVerified) VALUES(?,?,?,?,1)",
          id,
          email,
          "Pixea test " + role,
          JSON.stringify(roles),
        );
        if (roles.includes("photographer"))
          await sql("INSERT INTO photographer(userId) VALUES(?)", id);
        await sql(
          "INSERT INTO session(sessionToken,userId,expires) VALUES(?,?,?)",
          sessions[role],
          id,
          Date.now() + 300000,
        );
      }
    } else {
      const contentId = crypto.randomUUID();
      await sql(
        'INSERT INTO "guest-cart" (id,content) VALUES (?,?)',
        cart,
        JSON.stringify({ id: contentId, saved: new Date().toISOString() }),
      );
      cleanup.push(() => sql('DELETE FROM "guest-cart" WHERE id=?', cart));
      if (suite === "upload" || suite === "batch" || suite === "order") {
        // Only this run's random cart namespace. Never accept deletion
        // targets from a browser response or from application code.
        const digest = await fingerprint("guest/" + contentId);
        for (const type of ["original", "thumbnail"]) {
          const prefix = type + "/" + digest + "/";
          cleanup.push(async () => {
            const rows = await api(objects, "GET", undefined, { prefix });
            const keys = rows.map((o) => o.key);
            if (
              keys.some(
                (k) =>
                  !k.startsWith(prefix) ||
                  !/^[0-9a-f-]{36}$/.test(k.slice(prefix.length)),
              )
            )
              throw Error("Unexpected preview object");
            if (keys.length) {
              await api(objects, "DELETE", keys);
              if ((await api(objects, "GET", undefined, { prefix })).length)
                throw Error("R2 cleanup failed");
            }
          });
        }
      }
    }
    const options = {
      origin,
      cart,
      sessions,
      suite,
      screenshot,
      headers: {
        "CF-Access-Client-Id": token.client_id,
        "CF-Access-Client-Secret": token.client_secret,
      },
    };
    const code =
      "async input => (" +
      scenario.toString() +
      ")(input," +
      JSON.stringify(options) +
      ")";
    result = await api("/browser-rendering/script", "POST", {
      code,
      library: "playwright",
      timeout: 60000,
    });
  } finally {
    const failures = [];
    for (const [index, dispose] of cleanup.entries()) {
      try {
        await dispose();
      } catch {
        failures.push(index);
      }
    }
    if (failures.length)
      throw Error("Check preview cleanup steps " + failures.join(","));
  }
  if (typeof result?.ok !== "boolean") throw Error("Invalid browser response");
  return { origin, name, tag: annotations["workers/tag"], suite, ...result };
}
