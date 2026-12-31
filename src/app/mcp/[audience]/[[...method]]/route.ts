import {
  enabled,
  discovery,
  exchange,
  registration,
  json,
  valid,
} from "@/mcp/oauth";
import { challenge, rpc } from "@/mcp/rpc";

async function handler(request: Request) {
  const url = new URL(request.url);
  const [, , server, ...suffix] = url.pathname.split("/");
  const method = suffix.join("/");
  if (
    !enabled(url) ||
    !valid(server) ||
    url.search ||
    url.pathname.endsWith("/")
  )
    return new Response(null, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin)
    return json({ error: "Forbidden origin" }, 403);
  if (request.method === "GET") {
    if (method === ".well-known/oauth-authorization-server")
      return discovery(url.origin, server, false);
    if (!method && !request.headers.get("authorization"))
      return challenge(url.origin, server);
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }
  const type = request.headers.get("content-type")?.split(";")[0].trim();
  const limit = method ? 16384 : 256000;
  if (Number(request.headers.get("content-length")) > limit)
    return json({ error: "Too large" }, 413);
  async function read() {
    const reader = request.body?.getReader();
    if (!reader) throw new Error();
    let size = 0,
      body = "";
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new Error();
      }
      body += decoder.decode(value, { stream: true });
    }
    return body + decoder.decode();
  }
  try {
    if (method === "token" || method === "revoke") {
      if (type !== "application/x-www-form-urlencoded")
        return json({ error: "invalid_request" }, 415);
      return await exchange(
        url.origin,
        server,
        new URLSearchParams(await read()),
        method === "revoke",
      );
    }
    if (type !== "application/json")
      return json({ error: "invalid_request" }, 415);
    if (method === "register")
      return registration(
        url.origin + "/mcp/" + server,
        JSON.parse(await read()),
      );
    if (!method)
      return await rpc(request, server, async () => JSON.parse(await read()));
    return new Response(null, { status: 404 });
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
}
export { handler as GET, handler as POST };
