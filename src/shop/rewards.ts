import { applyDiscount } from "./discounts.ts";
import type { Line, Saving } from "./model";

export const rewardTestsEnabled = () =>
  process.env.PIXEA_ENVIRONMENT === "test";

export type Reward = { orderId: string; percent: number };

export function parsePolicy(input: unknown) {
  if (!input || typeof input !== "object" || !("mode" in input)) return;
  if (input.mode === "off") return { minimum: 0, rates: [] };
  if (
    (input.mode !== "fixed" && input.mode !== "random") ||
    !("minimum" in input) ||
    typeof input.minimum !== "string" ||
    !/^\d{1,8}([.,]\d{1,2})?$/.test(input.minimum) ||
    !("rates" in input) ||
    typeof input.rates !== "string"
  )
    return;
  const minimum = Math.round(Number(input.minimum.replace(",", ".")) * 100);
  const values = input.rates.split(",").map((value) => value.trim());
  if (
    minimum > 2147483647 ||
    !values.every((value) => /^[1-9]\d?$/.test(value)) ||
    new Set(values).size !== values.length ||
    (input.mode === "fixed" ? values.length !== 1 : values.length < 2)
  )
    return;
  return { minimum, rates: values.map(Number) };
}

export async function saveResponse(
  db: D1Database,
  orderId: string,
  userId: string,
  response: string,
  draw = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32,
) {
  if (!response.trim() || response.length > 2000) return false;
  const result = await db
    .prepare(
      `
    INSERT INTO feedback(orderId,response,userId,percent)
    SELECT o.id, ?, u.id,
      CASE WHEN ?=1 AND o.total>=p.minimum AND json_array_length(p.rates)>0
      THEN json_extract(p.rates, '$['||cast(?*json_array_length(p.rates) AS integer)||']') END
    FROM "order" o
    JOIN "user" u ON u.id=? AND u.emailVerified IS NOT NULL
    LEFT JOIN feedbackPolicy p ON p.id=1
    WHERE o.id=? AND o.status='delivered' AND o.snapshot IS NOT NULL
    AND (o.userId=u.id OR (o.userId IS NULL AND o.email=lower(u.email)))
    ON CONFLICT(orderId) DO NOTHING
  `,
    )
    .bind(response.trim(), Number(rewardTestsEnabled()), draw, userId, orderId)
    .run();
  return result.meta.changes === 1;
}

export const bestReward = `
 SELECT f.orderId, f.percent FROM feedback f
 JOIN "user" u ON u.id=f.userId AND u.emailVerified IS NOT NULL
 WHERE f.userId=? AND f.percent BETWEEN 1 AND 99 AND f.redeemedBy IS NULL
 ORDER BY f.percent DESC, f.created, f.orderId LIMIT 1`;

export function applyReward(
  lines: Line[],
  award: Reward | null,
): {
  lines: Line[];
  reward?: Saving;
} {
  return applyDiscount(
    lines,
    award
      ? {
          source: "feedback",
          reason: "order-feedback",
          percent: award.percent,
          printsOnly: false,
        }
      : null,
  );
}
