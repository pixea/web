import { z } from "zod";
import { readCart } from "@/db/cart";
import { activeProducts } from "@/hooks/useCart/editor";
import { payload, readResult } from "@/shop/instructions/interpret";
import { selection } from "@/shop/instructions/plan";
import { service, pause } from "@/shop/instructions/service";

const input = z.object({
  locale: z.enum(["sk", "en"]),
  cart: z.string(),
  item: z.string(),
  text: z.string().min(1).max(1000),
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
  const { locale, text, ids, cart, item } = data.data;
  if (/[^\s@]+@[^\s@]+\.[^\s@]+|(?:\+?\d[ -]?){9,}/.test(text))
    return output(null, 400);
  const active = await readCart();
  const line = active?.content.items?.find((i) => i.id === item);
  if (
    !active ||
    active.content.id !== cart ||
    !line ||
    JSON.stringify(selection(line)) !== JSON.stringify(ids)
  )
    return output(null, 409);
  const config = service();
  if (!config) return output(null, 503);
  const { key, model, limit } = config;
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (!(await limit.limit({ key: ip })).success) return output(null, 429);
  const products = await activeProducts(locale);
  const start = Date.now();
  function report(outcome: string) {
    const event = {
      event: "print_request",
      locale,
      model,
      count: ids.length,
      outcome,
      ms: Date.now() - start,
    };
    if (["billing", "credentials"].includes(outcome)) console.error(event);
    else console.info(event);
  }
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        authorization: "Bearer " + key,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify(payload(model, locale, text, line, products)),
    });
    const result = await response.json().catch(() => null);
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
      report(reason);
      return output(null, 503);
    }
    const decision = readResult(result);
    report(decision?.kind ?? "invalid");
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
