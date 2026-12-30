import { getCloudflareContext } from "@opennextjs/cloudflare";
import { record, type ProviderOutcome } from "@/shop/instructions/metrics";
import { z } from "zod";
import { readCart } from "@/db/cart";
import { activeProducts } from "@/hooks/useCart/editor";
import { payload, readResult } from "@/shop/instructions/interpret";
import { isPrivate, requestLimit } from "@/shop/instructions/check";
import { scope } from "@/shop/request";
import { service, pause } from "@/shop/instructions/service";

const input = z.object({
  locale: z.enum(["sk", "en"]),
  cart: z.string(),
  /** New files. Without it, the request is about the order so far. */
  item: z.string().optional(),
  text: z.string().min(1).max(requestLimit),
  /** Starts over, so the model must not see the current settings. */
  replace: z.boolean().optional(),
  ids: z.array(z.string().max(128)).min(1).max(2000),
});

export async function POST(request: Request) {
  const output = (result: unknown, status = 200) =>
    Response.json(result, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (
    request.headers.get("origin") !== new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return output(null, 403);
  const data = input.safeParse(await request.json().catch(() => null));
  if (!data.success || !data.data.text.trim()) return output(null, 400);
  const { locale, text, ids, cart, item, replace } = data.data;
  if (isPrivate(text)) return output(null, 400);
  const { ORDER_METRICS } = getCloudflareContext().env;
  const sample = { locale, count: ids.length };
  function blocked(outcome: "stale" | "paused" | "rate_limit", status: number) {
    record(ORDER_METRICS, request.url, {
      ...sample,
      stage: "blocked",
      outcome,
    });
    return output(null, status);
  }
  const active = await readCart();
  const source = active && scope(active.content, item);
  if (
    !active ||
    active.content.id !== cart ||
    !source ||
    JSON.stringify(source.ids) !== JSON.stringify(ids)
  )
    return blocked("stale", 409);
  const config = service();
  if (!config) return blocked("paused", 503);
  const { key, model, limit } = config;
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (!(await limit.limit({ key: ip })).success)
    return blocked("rate_limit", 429);
  const products = await activeProducts(locale);
  const body = JSON.stringify(
    payload(
      model,
      locale,
      text,
      replace ? { ...source, draft: true } : source,
      products,
    ),
  );
  const start = Date.now();
  function report(outcome: ProviderOutcome, ms = Date.now() - start) {
    record(ORDER_METRICS, request.url, {
      ...sample,
      stage: "openai",
      outcome,
      ms,
    });
    if (outcome === "credentials" || outcome === "billing")
      console.error({ event: "print_request", outcome });
  }
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        authorization: "Bearer " + key,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(12000),
      body,
    });
    const result = await response.json().catch(() => null);
    const elapsed = Date.now() - start;
    if (!response.ok) {
      const reason =
        response.status === 401 ||
        response.status === 403 ||
        response.status === 404
          ? "credentials"
          : z
                .object({ error: z.object({ code: z.string() }) })
                .safeParse(result).data?.error.code === "insufficient_quota"
            ? "billing"
            : response.status === 429
              ? "limited"
              : "provider";
      pause(reason === "limited" ? 30 : reason === "provider" ? 15 : 600);
      report(reason, elapsed);
      return output(null, 503);
    }
    const decision = readResult(result);
    const outcome = decision?.kind ?? "invalid";
    report(outcome, elapsed);
    const processing = response.headers.get("openai-processing-ms");
    if (processing && /^\d{1,6}$/.test(processing))
      record(ORDER_METRICS, request.url, {
        ...sample,
        stage: "processing",
        outcome,
        ms: Number(processing),
      });
    return decision ? output(decision) : output(null, 502);
  } catch (error) {
    report(
      error instanceof Error && error.name === "TimeoutError"
        ? "timeout"
        : "offline",
    );
    return output(null, 503);
  }
}
