import targets from "../infra/cloudflare.json" with { type: "json" };
import { previewRouting, storefrontAccess } from "./access.mjs";

// The first promotion is explicit. Never select "latest" as a release target.
export function checkMainVersion(version, sha, productionId) {
  const annotations = version.annotations;
  if (
    !/^[a-f0-9]{40}$/.test(sha) ||
    annotations?.["workers/commit_sha"] !== sha
  )
    throw new Error("Deploy the verified main commit first");
  const required = {
    AUTH_SECRET: { type: "secret_text" },
    AUTH_RESEND_KEY: { type: "secret_text" },
    ASSETS: { type: "assets" },
    CONTACT_LIMIT: { type: "ratelimit", namespace_id: "1001" },
    ORDER_LIMIT: { type: "ratelimit", namespace_id: "1002" },
    ORDER_METRICS: {
      type: "analytics_engine",
      dataset: "pixea_orders_production",
    },
    TIMING_LIMIT: { type: "ratelimit", namespace_id: "1003" },
    IMAGES: { type: "images" },
    AUTH_TRUST_HOST: { type: "plain_text", text: "true" },
    AUTH_URL: { type: "plain_text", text: "https://pixea.sk" },
    PIXEA_MCP: { type: "plain_text", text: "private" },
    PIXEA_GOOGLE_CLIENT_ID: { type: "plain_text", text: targets.production.googleClientId },
    PIXEA_ENVIRONMENT: { type: "plain_text", text: "production" },
    DB: { type: "d1", database_id: productionId },
    PHOTOS: {
      type: "r2_bucket",
      bucket_name: "pixea-photos-production",
      jurisdiction: "eu",
    },
  };
  const bindings = version.resources.bindings.filter(
    (binding) =>
      !(
        binding.type === "secret_text" &&
        [
          "OPENAI_API_KEY", "OPENAI_ORDER_MODEL", "PIXEA_IBAN", "PIXEA_BENEFICIARY",
          "PIXEA_INVOICES",
          "PIXEA_VERTECO_CLIENT_ID", "PIXEA_VERTECO_CLIENT_SECRET", "PIXEA_VERTECO_MODE",
          "PIXEA_FIO_TOKEN", "PIXEA_FIO_MODE", "PIXEA_NOTICES", "PIXEA_RETENTION",
          "PACKETA_API_KEY", "PACKETA_API_PASSWORD", "PACKETA_SENDER", "PACKETA_WEIGHT_KG",
          "PIXEA_MAIL_ORIGIN", "PIXEA_STAFF_EMAIL", "PIXEA_INBOUND_RESEND_KEY",
          "PIXEA_RESEND_WEBHOOK_SECRET", "PIXEA_SUPPORT_INBOXES", "PIXEA_REPLY_DOMAIN",
        ].includes(binding.name)
      ),
  );
  if (
    !productionId ||
    bindings.length !== Object.keys(required).length ||
    !Object.entries(required).every(([name, spec]) => {
      const b = bindings.find((b) => b.name === name);
      return (
        b &&
        Object.entries(spec).every(
          ([k, v]) =>
            (k === "database_id" ? (b.database_id ?? b.id) : b[k]) === v,
        )
      );
    })
  )
    throw new Error("Unexpected production release bindings");
}

export async function privateStorefront(
  request,
  zoneRead,
  { sha, productionId, emails, apply = false, release },
) {
  const get = (path) => request({ method: "GET", path });
  const script = "/workers/scripts/pixea-production";
  const hostname = "pixea.sk";
  const domains = async () => {
    const live = (await get("/workers/domains")).filter(
      (d) => d.hostname === hostname || d.service === "pixea-production",
    );
    if (
      live.length > 1 ||
      live.some(
        (d) =>
          d.hostname !== hostname ||
          d.service !== "pixea-production" ||
          d.enabled !== true ||
          typeof d.previews_enabled !== "boolean",
      )
    )
      throw new Error("Review existing Worker domains");
    return live.length === 1;
  };
  const attached = await domains();
  const zone = await zoneRead("/zones?name=pixea.sk");
  if (
    zone.length !== 1 ||
    zone[0].name !== hostname ||
    zone[0].status !== "active"
  )
    throw new Error("Verify the active Pixea zone");
  const prefix = "/zones/" + zone[0].id;
  if ((await zoneRead(prefix + "/workers/routes")).length)
    throw new Error("Review existing Worker routes");
  if (
    !attached &&
    (await zoneRead(prefix + "/dns_records?name=pixea.sk")).some((d) =>
      ["A", "AAAA", "CNAME", "HTTPS"].includes(d.type),
    )
  )
    throw new Error("Refusing to replace existing storefront DNS");
  const preview = await previewRouting(request, "pixea-production", emails);
  if (!preview.enabled || !preview.access.verified)
    throw new Error("Check preview and version protection");
  const current = async () => {
    const versions = (await get(script + "/deployments")).deployments[0]
      .versions;
    if (versions.length !== 1 || versions[0].percentage !== 100)
      throw new Error("Review split production traffic");
    return versions[0].version_id;
  };
  const previous = await current();
  const target = release ?? previous;
  if (!/^[a-f0-9-]{36}$/.test(target)) throw new Error("Invalid release ID");
  checkMainVersion(
    await get(script + "/versions/" + target),
    sha,
    productionId,
  );
  const policy = await storefrontAccess(request, emails);
  if (!policy.verified)
    throw new Error("Configure private storefront Access first");
  const promote = target !== previous;
  if (promote && attached)
    throw new Error("Initial promotion requires a disconnected domain");
  if (!apply) return { promote, attach: !attached };
  if (promote) {
    if ((await current()) !== previous)
      throw new Error("Production changed during review");
    await request({
      method: "POST",
      path: script + "/deployments",
      body: {
        strategy: "percentage",
        versions: [{ version_id: target, percentage: 100 }],
        annotations: { "workers/message": "Protected Pixea main " + sha },
      },
    });
  }
  if ((await current()) !== target)
    throw new Error("Verify deployment before attaching pixea.sk");
  if (!attached) {
    if (!(await storefrontAccess(request, emails)).verified)
      throw new Error("Missing storefront protection");
    await request({
      method: "PUT",
      path: "/workers/domains",
      body: {
        hostname,
        zone_id: zone[0].id,
        service: "pixea-production",
        enabled: true,
        previews_enabled: false,
      },
    });
  }
  if (!(await domains()) || !(await storefrontAccess(request, emails)).verified)
    throw new Error("Recheck private storefront");
  return { promote: false, attach: false };
}
