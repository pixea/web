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

/** The permission names the discount it was given for, so a later change of
 *  the offer never touches it. */
export const consentFor = (percent: number) => `pixea-quote-${percent}-v1`;
export const publicationVersion = consentFor(5);
const syntheticVersion = "feedback-policy-test";
export const consentVersion = (percent = 5) =>
  rewardTestsEnabled() ? syntheticVersion : consentFor(percent);
/** Permission `p` given for exactly the discount feedback `f` got. */
export const permitted = "p.permissionVersion='pixea-quote-'||f.percent||'-v1'";
const offered = `coalesce((SELECT json_extract(value,'$.percent') FROM settingVersion
  WHERE key='reward' ORDER BY id DESC LIMIT 1),5)`;

export type Permission = { locale: "sk" | "en"; version: string };

export async function saveResponse(
  db: D1Database,
  orderId: string,
  userId: string,
  response: string,
  permission?: Permission,
  draw = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32,
) {
  if (
    !response.trim() ||
    response.length > 2000 ||
    (permission &&
      (typeof permission.version !== "string" ||
        !["en", "sk"].includes(permission.locale)))
  )
    return false;
  const save = db
    .prepare(
      `
    INSERT INTO feedback(orderId,response,userId,percent)
    SELECT o.id, ?1, u.id,
      CASE WHEN ?2 IS NULL THEN NULL WHEN ?3=0 THEN ${offered}
      WHEN o.total>=p.minimum AND json_array_length(p.rates)>0
      THEN json_extract(p.rates, '$['||cast(?4*json_array_length(p.rates) AS integer)||']') END
    FROM "order" o
    JOIN "user" u ON u.id=?5 AND u.emailVerified IS NOT NULL
    LEFT JOIN feedbackPolicy p ON p.id=1
    WHERE o.id=?6 AND o.status='delivered' AND o.snapshot IS NOT NULL
    AND o.cancelledAt IS NULL
    AND (o.userId=u.id OR (o.userId IS NULL AND o.email=lower(u.email)))
    -- The offer can change while the form is open.
    AND (?2 IS NULL OR ?2=CASE WHEN ?3=0 THEN 'pixea-quote-'||${offered}||'-v1' ELSE '${syntheticVersion}' END)
    ON CONFLICT(orderId) DO NOTHING
  `,
    )
    .bind(
      response.trim(),
      permission?.version ?? null,
      Number(rewardTestsEnabled()),
      draw,
      userId,
      orderId,
    );
  if (!permission) return (await save.run()).meta.changes === 1;
  const [result] = await db.batch([
    save,
    db
      .prepare(
        `INSERT INTO feedbackPublication(orderId,locale,permissionVersion)
      SELECT ?,?,? WHERE changes()=1`,
      )
      .bind(orderId, permission.locale, permission.version),
  ]);
  return result.meta.changes === 1;
}

function available(test: boolean) {
  return `
    SELECT f.orderId, f.percent FROM feedback f
    JOIN "user" u ON u.id=f.userId AND u.emailVerified IS NOT NULL
    JOIN feedbackPublication p ON p.orderId=f.orderId
    WHERE f.userId=? AND f.redeemedBy IS NULL
      AND ${test ? `p.permissionVersion='${syntheticVersion}'` : permitted}
      AND f.percent BETWEEN 1 AND 99
    ORDER BY f.percent DESC, f.created, f.orderId LIMIT 1`;
}

export const bestReward = available(false);
export const checkoutReward = () => available(rewardTestsEnabled());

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
          printsOnly: true,
        }
      : null,
  );
}
