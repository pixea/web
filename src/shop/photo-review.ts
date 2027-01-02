import { photoFit, type Crop } from "../utils/photo-fit.ts";

/** Below this share nobody has to look at what the paper cuts off. */
const trimLimit = 15;
/** Prints look sharp from here up. The same limit as photoFit's `soft`. */
const sharpPpi = 200;

export type Concern = "missing" | "unknown" | "soft" | "crop";

/** What the numbers say about one photo. An empty list of concerns means
 *  nobody has to look at it. Blur, faces and colours still need a person. */
export function inspectPhoto(
  file: { metadata?: Record<string, unknown>; crop?: Crop },
  dimensions: number[],
  missing = false,
) {
  const fit = photoFit(file.metadata, dimensions);
  // A crop the customer placed is their decision.
  const trimmed = fit
    ? Math.round(
        100 * Math.max(fit.overflowX / fit.width, fit.overflowY / fit.height),
      )
    : 0;
  const concerns: Concern[] = missing
    ? ["missing"]
    : !fit
      ? ["unknown"]
      : [
          ...(fit.soft ? (["soft"] as const) : []),
          ...(!file.crop && trimmed >= trimLimit ? (["crop"] as const) : []),
        ];
  return { fit, trimmed, concerns };
}

/** Pixels a sharp print of this size needs, and the largest sharp print of
 *  this photo in whole centimetres. Both with the shorter side first. */
export function sharpLimits(
  { width, height }: { width: number; height: number },
  dimensions: number[],
) {
  const sorted = (pair: number[]) => pair.toSorted((a, b) => a - b);
  return {
    pixels: sorted(dimensions).map((mm) => Math.ceil((mm / 25.4) * sharpPpi)),
    centimetres: sorted([width, height]).map((px) =>
      Math.floor((px / sharpPpi) * 2.54),
    ),
  };
}

const waiting = `FROM "order" WHERE status='new' AND cancelledAt IS NULL
  AND snapshot IS NOT NULL AND reference IS NOT NULL AND total IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM orderCorrection c WHERE c.orderId="order".id AND c.submittedAt IS NULL)`;

/** Orders a person has to check before printing, oldest first. One that waits
 *  for the customer's correction comes back once they answer. */
export async function reviewQueue(db: D1Database, limit = 500) {
  const { results } = await db
    .prepare(`SELECT id,reference ${waiting} ORDER BY created,id LIMIT ?`)
    .bind(limit)
    .all<{ id: string; reference: string }>();
  return results;
}

export async function waitingForReview(db: D1Database) {
  return (await db.prepare(`SELECT count(*) n ${waiting}`).first<number>("n"))!;
}
