import { machinePaths } from "../mcp/paths.mjs";
// Keep the team list out of Git. The apex has a separate policy so its
// eventual public launch cannot remove preview protection.
export function storefrontAccess(request, emails, apply = false) {
  return verifyAccess(request, "pixea-production", emails, apply, true);
}
export async function previewAccess(
  request,
  workerName,
  emails,
  apply = false,
) {
  return verifyAccess(request, workerName, emails, apply, false);
}
// Only complete, literal machine routes may be public. The consent/review
// screen, human login and storefront remain protected during rollout and rollback.
function validStorefrontPaths(overrides) {
  const paths = new Set(overrides.map((rule) => rule?.path_pattern));
  if (
    paths.size !== overrides.length ||
    overrides.some((rule) => rule?.behavior !== "public")
  )
    return false;
  paths.delete("/api/webhooks/resend");
  return (
    paths.size === 0 ||
    (paths.size === machinePaths.length &&
      machinePaths.every((path) => paths.has(path)))
  );
}

async function verifyAccess(request, workerName, emails, apply, storefront) {
  const get = (path) => request({ method: "GET", path });
  const create = (path, body) => request({ method: "POST", path, body });
  if (!["pixea-production", "pixea-preview"].includes(workerName))
    throw new Error("Unexpected preview parent");
  const org = await get("/access/organizations");
  if (!org?.auth_domain) throw new Error("Complete Zero Trust setup first");
  const worker = await get("/workers/workers/" + workerName);
  if (!worker.id || worker.name !== workerName)
    throw new Error("Unknown Worker");
  const team = [
    ...new Set((emails ?? "").split(",").map((x) => x.trim().toLowerCase())),
  ].sort();
  if (team.some((x) => !/^[-a-z0-9._+]+@[-a-z0-9.]+\.[a-z]{2,}$/.test(x)))
    throw new Error("Set PIXEA_PREVIEW_EMAILS to the approved team addresses");
  const appName = storefront
    ? "Pixea private storefront"
    : workerName === "pixea-production"
      ? "Pixea branch previews"
      : "Pixea legacy previews";
  const providers = await get("/access/identity_providers");
  const apps = await get("/access/apps");
  const owned = apps.filter((a) => a.name === appName);
  if (
    owned.length > 1 ||
    apps.some(
      (a) =>
        a.name !== appName &&
        (storefront
          ? [
              a.domain,
              ...(a.self_hosted_domains ?? []),
              ...(a.destinations ?? []).map((d) => d.uri),
            ].some((uri) => uri?.split("/")[0] === "pixea.sk")
          : a.destinations?.some(
              (d) =>
                d.worker_id === worker.id ||
                ["all_workers", "all_preview_workers"].includes(d.type),
            )),
    )
  )
    throw new Error("Review existing Access coverage");
  let app = owned[0];
  const pins = providers.filter((p) => p.type === "onetimepin");
  if (pins.length > 1) throw new Error("Review duplicate PIN providers");
  let [otp] = pins;
  if (app && !otp)
    throw new Error("Existing policy is missing its PIN provider");
  if (!app && !apply) return { createProvider: !otp, createPolicy: true };
  if (!otp)
    otp = await create("/access/identity_providers", {
      name: "One-time PIN",
      type: "onetimepin",
      config: {},
    });
  if (!otp.id || otp.type !== "onetimepin")
    throw new Error("Cannot verify PIN provider");
  if (!app)
    app = await create("/access/apps", {
      name: appName,
      type: "self_hosted",
      app_launcher_visible: false,
      ...(storefront
        ? {
            domain: "pixea.sk",
            destinations: [{ type: "public", uri: "pixea.sk" }],
          }
        : { destinations: [{ type: "preview_worker", worker_id: worker.id }] }),
      allowed_idps: [otp.id],
      session_duration: "24h",
      policies: [
        {
          name: "Approved Pixea testers",
          decision: "allow",
          precedence: 1,
          include: team.map((email) => ({ email: { email } })),
        },
      ],
    });
  if (!app.id) throw new Error("Missing Access app ID");
  const path = "/access/apps/" + app.id;
  const live = await get(path);
  const dest = live.destinations?.[0];
  const overrides = dest?.overrides ?? [];
  const policies = await get(path + "/policies");
  const rule = policies[0];
  if (
    live.type !== "self_hosted" ||
    live.name !== appName ||
    live.destinations?.length !== 1 ||
    !Array.isArray(overrides) ||
    (storefront ? !validStorefrontPaths(overrides) : overrides.length !== 0) ||
    (storefront
      ? dest.type !== "public" ||
        dest.uri !== "pixea.sk" ||
        live.domain !== "pixea.sk" ||
        live.self_hosted_domains?.some((d) => d !== "pixea.sk")
      : dest.type !== "preview_worker" ||
        dest.worker_id !== worker.id ||
        live.domain ||
        live.self_hosted_domains?.length) ||
    live.session_duration !== "24h" ||
    live.app_launcher_visible !== false ||
    live.options_preflight_bypass ||
    live.allowed_idps?.length !== 1 ||
    live.allowed_idps[0] !== otp.id ||
    policies.length !== 1 ||
    rule.decision !== "allow" ||
    rule.exclude?.length ||
    rule.require?.length ||
    rule.include?.some((r) => Object.keys(r).length !== 1 || !r.email?.email) ||
    rule.include?.length !== team.length ||
    !team.every((e) =>
      rule.include.some((r) => r.email?.email?.toLowerCase() === e),
    )
  )
    throw new Error("Review Pixea Access app, login method and allowlist");
  return {
    createProvider: false,
    createPolicy: false,
    verified: true,
    approved: team.length,
  };
}

// The production hostname stays off. Never enable preview URLs before verifying
// the exact Worker destination, identity provider and team in the live account.
export async function previewRouting(
  request,
  workerName,
  emails,
  apply = false,
) {
  if (workerName !== "pixea-production")
    throw new Error("Unexpected routing target");
  const path = "/workers/scripts/" + workerName + "/subdomain";
  const current = async () => {
    const route = await request({ method: "GET", path });
    if (route.enabled !== false || typeof route.previews_enabled !== "boolean")
      throw new Error("Review production workers.dev routing");
    return route.previews_enabled;
  };
  const enabled = await current();
  const access = await previewAccess(request, workerName, emails);
  if (!access.verified && (enabled || apply))
    throw new Error("Verify preview Access first");
  if (!enabled && apply) {
    await request({
      method: "POST",
      path,
      body: { enabled: false, previews_enabled: true },
    });
    if (!(await current())) throw new Error("Preview routing did not converge");
    return { access, enabled: true };
  }
  return { access, enabled };
}
