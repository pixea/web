// Plan by default. Existing assets are adopted by exact name, never replaced.
// The read-only preview inventory is also the source of truth for branch builds.
export async function inspect(request, targets) {
  async function get(path, jurisdiction) {
    return request({
      method: "GET",
      path,
      ...(jurisdiction && {
        headers: { "cf-r2-jurisdiction": jurisdiction },
      }),
    });
  }
  const workers = await get("/workers/workers");
  // The retired Worker and the active preview database have the same name.
  // Check routing and builds without changing either resource.
  const legacy = workers.find((w) => w.name === "pixea-preview");
  if (legacy) {
    if (
      !legacy.id ||
      legacy.subdomain?.enabled !== false ||
      legacy.subdomain?.previews_enabled !== false ||
      (await get("/workers/domains")).some((d) => d.service === legacy.name) ||
      (await get("/builds/workers/" + legacy.id + "/triggers")).length !== 0
    )
      throw new Error("Review retired pixea-preview Worker routing and builds");
  }
  const databases = await get("/d1/database");
  const standard = (await get("/r2/buckets")).buckets;
  const eu = (await get("/r2/buckets", "eu")).buckets;
  const create = [];
  const ids = {};
  if (targets.worker !== "pixea-production")
    throw new Error("Unexpected Worker");
  for (const env of ["preview", "production"]) {
    const t = targets[env];
    const isProd = env === "production";
    const name = isProd ? "pixea-production" : "pixea-preview";
    if (
      !t ||
      t.worker !== undefined ||
      t.database !== name ||
      t.bucket !== name.replace("pixea-", "pixea-photos-") ||
      t.jurisdiction !== (isProd ? "eu" : undefined)
    ) {
      throw new Error("Unexpected resource target");
    }
    const missing = (path, body, headers) => {
      if (!isProd)
        throw new Error("Expected existing preview resource " + body.name);
      create.push({ method: "POST", path, body, ...(headers && { headers }) });
    };
    const db = databases.find((d) => d.name === t.database);
    if (!db) {
      missing("/d1/database", {
        name: t.database,
        jurisdiction: t.jurisdiction,
      });
    } else {
      if (!db.uuid || db.jurisdiction !== "eu")
        throw new Error("Unexpected D1 metadata for " + t.database);
      ids[env] = db.uuid;
    }
    if ((isProd ? standard : eu).some((b) => b.name === t.bucket)) {
      throw new Error("Wrong R2 jurisdiction for " + t.bucket);
    }
    if (!(isProd ? eu : standard).some((b) => b.name === t.bucket)) {
      missing(
        "/r2/buckets",
        { name: t.bucket },
        { "cf-r2-jurisdiction": "eu" },
      );
    } else {
      const prefix = "/r2/buckets/" + t.bucket + "/domains/";
      const managed = await get(prefix + "managed", t.jurisdiction);
      const custom = await get(prefix + "custom", t.jurisdiction);
      if (managed.enabled !== false || custom.domains.length !== 0) {
        throw new Error("Bucket must be private " + t.bucket);
      }
    }
  }
  const worker = workers.find((w) => w.name === targets.worker);
  if (worker?.subdomain?.enabled)
    throw new Error("Unexpected production workers.dev access");
  if (!worker)
    create.push({
      method: "POST",
      path: "/workers/workers",
      body: {
        name: targets.worker,
        subdomain: { enabled: false, previews_enabled: false },
      },
    });
  if (
    !targets.preview ||
    !targets.production ||
    (ids.production && ids.production === ids.preview)
  ) {
    throw new Error("Two distinct environments required");
  }
  return { ids, create };
}
