import { getCloudflareContext } from "@opennextjs/cloudflare";

let pausedUntil = 0;
export function pause(seconds: number) {
  pausedUntil = Date.now() + seconds * 1000;
}
export function service() {
  const { ORDER_LIMIT: limit } = getCloudflareContext().env;
  const key = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_ORDER_MODEL;
  if (
    process.env.PIXEA_ENVIRONMENT === "preview" ||
    !key ||
    !model ||
    !limit ||
    Date.now() < pausedUntil
  )
    return;
  return { key, model, limit };
}
