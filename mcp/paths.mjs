// Access must not expose the consent, review, upload or account pages.
// Use literal matches. Adding another server never grants it public ingress.
export const machinePaths = ["customer", "professionals", "staff"].flatMap(
  (server) => {
    const base = "/mcp/" + server;
    return [
      base,
      base + "/token",
      base + "/register",
      base + "/revoke",
      "/.well-known/oauth-protected-resource" + base,
      "/.well-known/oauth-authorization-server" + base,
      base + "/.well-known/oauth-authorization-server",
    ];
  },
);
// Set only on the private production target. A preview, custom studio domain
// or local production build cannot opt in by changing the Host header.
export function liveMcp(origin, env) {
  return (
    origin === "https://pixea.sk" &&
    env.PIXEA_ENVIRONMENT === "production" &&
    env.PIXEA_MCP === "private"
  );
}

export async function machineRequest(request, env, handle) {
  const url = new URL(request.url);
  if (
    !machinePaths.includes(url.pathname) ||
    !(
      (env.PIXEA_ENVIRONMENT === "preview" &&
        url.origin === "https://dev.pixea.sk") ||
      (liveMcp(url.origin, env) && env.TIMING_LIMIT)
    ) ||
    url.search ||
    !["GET", "POST"].includes(request.method)
  )
    return new Response(null, { status: 404 });
  // Don't let cookies, persona selection, Next actions or rewrite headers enter
  // from a machine endpoint. The app resolves the actor from the grant alone.
  const headers = new Headers({ Host: url.host, "X-Forwarded-Proto": "https" });
  for (const name of [
    "content-type",
    "content-length",
    "authorization",
    "origin",
    "accept-language",
    "mcp-protocol-version",
  ]) {
    if (request.headers.has(name)) headers.set(name, request.headers.get(name));
  }
  const limited =
    env.TIMING_LIMIT &&
    (await env.TIMING_LIMIT.limit({
      key: "mcp:" + request.headers.get("cf-connecting-ip"),
    }));
  if (limited && !limited.success)
    return new Response(null, {
      status: 429,
      headers: { "retry-after": "60" },
    });
  const response = await handle(
    new Request(url.href, {
      method: request.method,
      headers,
      body: request.body,
    }),
  );
  const outgoing = new Headers(response.headers);
  outgoing.delete("set-cookie");
  outgoing.set("Cache-Control", "private, no-store");
  return new Response(response.body, {
    status: response.status,
    headers: outgoing,
  });
}
