import { z } from "zod";
import { orderEffort, orderModel } from "./model.ts";

export const timing = z.strictObject({
  locale: z.enum(["sk", "en"]),
  count: z.int().min(1).max(2000),
  stage: z.enum([
    "examples",
    "upload",
    "endpoint",
    "quote",
    "after_upload",
    "offer",
    "idea",
    "clarification",
    "unavailable",
    "fallback",
    "save_error",
    "stale",
    "skipped",
    "abandoned",
    "edited",
    "applied",
    "manual_complete",
    "assisted_complete",
    "fallback_complete",
  ]),
  ms: z.int().min(0).max(3600000).optional(),
});
export type Timing = z.infer<typeof timing>;

export type ProviderOutcome =
  | "direct"
  | "idea"
  | "quantity"
  | "clarify"
  | "unavailable"
  | "credentials"
  | "billing"
  | "limited"
  | "provider"
  | "invalid"
  | "timeout"
  | "offline";
type Measurement =
  | Timing
  | {
      locale: "sk" | "en";
      count: number;
      stage: "openai" | "processing" | "blocked";
      outcome: ProviderOutcome | "paused" | "rate_limit" | "stale";
      ms?: number;
    };

export function record(
  dataset: AnalyticsEngineDataset | undefined,
  url: string,
  sample: Measurement,
) {
  if (!dataset) return;
  const { count, locale, stage, ms } = sample;
  const batch =
    count === 1
      ? "1"
      : count < 10
        ? "2-9"
        : count < 50
          ? "10-49"
          : count < 100
            ? "50-99"
            : "100+";
  const host = new URL(url).hostname;
  const source =
    host === "dev.pixea.sk"
      ? "dev"
      : host === "pixea.sk"
        ? "shop"
        : host.endsWith(".workers.dev")
          ? "checks"
          : "branch";
  const model = orderModel(process.env.OPENAI_ORDER_MODEL);
  try {
    dataset.writeDataPoint({
      indexes: [source + ":" + stage],
      blobs: [
        source,
        locale,
        /^gpt-[a-zA-Z0-9.-]{1,60}$/.test(model) ? model : "override",
        orderEffort,
        batch,
        stage,
        "outcome" in sample ? sample.outcome : "browser",
      ],
      doubles: [ms ?? -1],
    });
  } catch {
    console.warn("Order metric unavailable");
  }
}
