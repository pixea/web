export const request = (options) => send(options, false);
export function zoneRead(path) {
  if (!path.startsWith("/zones/") && !path.startsWith("/zones?"))
    throw new Error("Expected a zone inventory path");
  return send({ method: "GET", path }, true);
}
async function send({ method, path, body, headers }, zone) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } =
    process.env;
  if (!/^[a-f0-9]{32}$/.test(account ?? "") || !token)
    throw new Error("Choose an account and scoped Cloudflare token");
  const res = await fetch(
    "https://api.cloudflare.com/client/v4" +
      (zone ? "" : "/accounts/" + account) +
      path,
    {
      method,
      redirect: "error",
      body: body && JSON.stringify(body),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...headers,
      },
    },
  );
  const reply = await res.json();
  if (!res.ok || !reply.success)
    throw new Error(method + " " + path + " failed (" + res.status + ")");
  if (
    reply.result_info?.total_pages > 1 ||
    reply.result_info?.is_truncated ||
    reply.result_info?.cursor ||
    reply.result?.truncated
  ) {
    throw new Error("Incomplete inventory for " + path);
  }
  return reply.result;
}
