// Plan only additive changes. Never copy a production binding or rotate a key.
export function previewBase(worker, targets, ids) {
  if (
    worker.name !== "pixea-production" ||
    worker.name !== targets.worker ||
    !worker.id ||
    !ids.preview ||
    !ids.production ||
    ids.preview === ids.production ||
    targets.preview.bucket !== "pixea-photos-preview" ||
    targets.preview.bucket === targets.production.bucket
  )
    throw new Error("Unexpected preview target");

  return checkPreviewBindings(
    worker.previews_base_config?.env ?? {},
    targets,
    ids.preview,
  );
}

export function checkPreviewBindings(env, targets, previewId) {
  const expected = {
    DB: { type: "d1", database_id: previewId },
    PHOTOS: { type: "r2_bucket", bucket_name: targets.preview.bucket },
    IMAGES: { type: "images" },
    AUTH_TRUST_HOST: { type: "plain_text", text: "true" },
    PIXEA_ENVIRONMENT: { type: "plain_text", text: "preview" },
    AUTH_SECRET: { type: "secret_text" },
    PIXEA_PREVIEW_RESEND_KEY: { type: "secret_text" },
    OPENAI_API_KEY: { type: "secret_text" },
    OPENAI_ORDER_MODEL: { type: "secret_text" },
  };
  if (env.PIXEA_SHIPPING)
    expected.PIXEA_SHIPPING = {
      type: "plain_text",
      text: JSON.stringify({ courier: { fee: 390, collection: 100 } }),
    };
  if (env.PIXEA_CORRECTIONS)
    expected.PIXEA_CORRECTIONS = { type: "plain_text", text: "1" };
  if (env.ORDER_METRICS)
    expected.ORDER_METRICS = {
      type: "analytics_engine",
      dataset: "pixea_orders_preview",
    };
  if (env.TIMING_LIMIT)
    expected.TIMING_LIMIT = { type: "ratelimit", namespace_id: "2003" };
  if (env.ORDER_LIMIT)
    expected.ORDER_LIMIT = { type: "ratelimit", namespace_id: "2002" };
  for (const [name, binding] of Object.entries(env)) {
    if (
      !Object.hasOwn(expected, name) ||
      Object.entries(expected[name]).some(
        ([key, value]) => binding[key] !== value,
      ) ||
      (name === "DB" && binding.id && binding.id !== previewId) ||
      (name === "PHOTOS" && binding.jurisdiction)
    )
      throw new Error("Review unexpected Previews Base binding " + name);
  }
  const add = Object.fromEntries(
    Object.entries(expected).filter(
      ([name, binding]) => !env[name] && binding.type !== "secret_text",
    ),
  );
  return {
    add,
    generateAuth: !env.AUTH_SECRET,
    missingMailKey: !env.PIXEA_PREVIEW_RESEND_KEY,
  };
}

export async function configurePreviewBase(
  request,
  targets,
  ids,
  apply = false,
) {
  const path = "/workers/workers/" + targets.worker;
  const read = async () =>
    previewBase(await request({ method: "GET", path }), targets, ids);
  const plan = await read();
  if (!apply || (!plan.generateAuth && !Object.keys(plan.add).length))
    return plan;
  const env = { ...plan.add };
  if (plan.generateAuth) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    env.AUTH_SECRET = {
      type: "secret_text",
      text: Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""),
    };
  }
  await request({
    method: "PATCH",
    path,
    headers: { "Content-Type": "application/merge-patch+json" },
    body: { previews_base_config: { env } },
  });
  const after = await read();
  if (after.generateAuth || Object.keys(after.add).length)
    throw new Error("Incomplete Previews Base update");
  return after;
}
