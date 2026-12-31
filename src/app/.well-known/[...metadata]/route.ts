import { discovery, enabled, valid } from "@/mcp/oauth";
export function GET(request: Request) {
  const url = new URL(request.url);
  const m = url.pathname.match(
    /^\/\.well-known\/oauth-(protected-resource|authorization-server)\/mcp\/([a-z]+)$/,
  );
  if (!enabled(url) || !m || !valid(m[2]))
    return new Response(null, { status: 404 });
  return discovery(url.origin, m[2], m[1] === "protected-resource");
}
