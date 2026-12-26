import { headers } from "next/headers";

export async function googleClient() {
  const client = process.env.PIXEA_GOOGLE_CLIENT_ID;
  if (!client || !/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(client))
    return;
  const host = (await headers()).get("host");
  if (host === "pixea.sk" && process.env.PIXEA_ENVIRONMENT === "production")
    return { client, origin: "https://pixea.sk" };
  if (!process.env.AUTH_URL && host && /^localhost:\d+$/.test(host))
    return { client, origin: "http://" + host };
}
