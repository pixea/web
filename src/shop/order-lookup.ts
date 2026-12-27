import type { Order } from "@/db/schema";
import type { Locales } from "@/i18n/locales";

export type Match = Pick<
  Order,
  "id" | "email" | "created" | "status" | "cancelledAt"
> & { reference: string; locale: Locales };

export function orderFilter(input: string) {
  const value = input.trim().toLowerCase();
  if (!value) return { sql: "1", params: [] };
  if (value.length > 254) return;
  if (value.includes("@"))
    return { sql: "o.email=?", params: [value], email: value };
  const reference = /^#?\s*(\d{1,10})$/.exec(value)?.[1];
  if (value.startsWith("#") && reference)
    return { sql: "o.reference=?", params: [reference] };
  if (!/^\+?[\d\s./()-]+$/.test(value)) return;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15)
    return reference
      ? { sql: "o.reference=?", params: [reference] }
      : undefined;
  const national = /^(?:0|(?:00)?421)?([1-9]\d{8})$/.exec(digits)?.[1];
  const variants = national
    ? [national, "0" + national, "421" + national, "00421" + national]
    : [digits];
  const phone =
    "replace(replace(replace(replace(replace(replace(replace(o.phone,' ',''),'+',''),'-',''),'.',''),'/',''),'(',''),')','')";
  const expression = phone + " IN (" + variants.map(() => "?").join(",") + ")";
  return reference
    ? {
        sql: "(o.reference=? OR " + expression + ")",
        params: [reference, ...variants],
      }
    : { sql: expression, params: variants };
}

export async function lookup(db: D1Database, input: string, page = 0) {
  const filter = orderFilter(input);
  if (!filter || !Number.isSafeInteger(page) || page < 0 || page > 1000)
    return [];
  const { results } = await db
    .prepare(
      `SELECT o.id,o.reference,o.email,o.created,o.status,o.cancelledAt,json_extract(o.snapshot,'$.locale') locale
    FROM "order" o WHERE o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL
    AND ${filter.sql} ORDER BY o.created DESC,o.id DESC LIMIT ? OFFSET ?`,
    )
    .bind(...filter.params, input.trim() ? 11 : 4, page * 10)
    .all<Match>();
  return results;
}
