import { getCloudflareContext } from "@opennextjs/cloudflare";
import { record, timing } from "@/shop/instructions/metrics";

export async function POST(request: Request) {
  const respond = (status: number) => new Response(null, { status });
  if (
    request.headers.get("origin") !== new URL(request.url).origin ||
    request.headers.get("content-type") !== "application/json"
  )
    return respond(403);
  const size = Number(request.headers.get("content-length"));
  if (!size || size > 512) return respond(413);
  const parsed = timing.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return respond(400);
  const { ORDER_METRICS, TIMING_LIMIT } = getCloudflareContext().env;
  if (ORDER_METRICS && TIMING_LIMIT) {
    const key = request.headers.get("cf-connecting-ip") ?? "local";
    if (!(await TIMING_LIMIT.limit({ key })).success) return respond(429);
    record(ORDER_METRICS, request.url, parsed.data);
  }
  return respond(204);
}
