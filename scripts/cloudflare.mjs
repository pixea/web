export async function request({ method, path, body, headers }) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } =
    process.env;
  if (!/^[a-f0-9]{32}$/.test(account ?? "") || !token)
    throw new Error("Choose an account and scoped Cloudflare token");
  const res = await fetch(
    "https://api.cloudflare.com/client/v4/accounts/" + account + path,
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
