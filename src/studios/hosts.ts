// A Workers Preview has one protected origin. Never send an invitation to
// a nested hostname under it or treat a production studio as a preview.
export function studioSite(
  host: string | undefined,
  environment?: string,
  origin?: string,
) {
  const local = host?.match(/^(?:[a-z0-9-]+\.)?(localhost(?::\d+)?)$/);
  const preview =
    environment === "preview" &&
    !!host &&
    /^(?:dev|[a-f0-9]{8}|[a-z0-9-]{1,25}-[a-f0-9]{10})(?:\.pixea\.sk|-pixea-production\.duras\.workers\.dev)$/.test(
      host,
    );
  const domain = local?.[1] ?? new URL(origin ?? "https://pixea.sk").host;
  const root = preview ? host : domain;
  return {
    host,
    root,
    domain,
    preview,
    protocol: local ? "http://" : "https://",
  };
}
