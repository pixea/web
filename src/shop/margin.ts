import { DateTime } from "luxon";
import type { Locales } from "@/i18n/locales";

const zone = "Europe/Bratislava";
export const pageSize = 40;

type Filter = {
  from?: string;
  to?: string;
  product?: string;
  missing?: string;
  page?: string;
};
export type MarginRow = {
  kind: "product" | "order" | "total";
  id: string;
  label: string;
  created: string;
  items: number;
  revenue: number;
  estimated: number | null;
  estimates: number;
  legacy: number;
  actual: number | null;
  recorded: number;
};

export function margin(row: MarginRow) {
  if (row.recorded !== row.items || row.actual === null) return null;
  const cents = row.revenue - row.actual;
  return { cents, ratio: row.revenue > 0 ? cents / row.revenue : null };
}

function day(input: unknown) {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input)) return;
  const date = DateTime.fromISO(input, { zone });
  if (date.isValid) return date;
}

export async function marginReport(
  db: D1Database,
  locale: Locales,
  filter: Filter,
) {
  const today = DateTime.now().setZone(zone);
  const from =
    filter.from === undefined ? today.startOf("month") : day(filter.from);
  const to = filter.to === undefined ? today.startOf("day") : day(filter.to);
  const product = typeof filter.product === "string" ? filter.product : "";
  const missing = filter.missing === "1";
  const page =
    typeof filter.page === "string" && /^[1-9]\d{0,6}$/.test(filter.page)
      ? Number(filter.page)
      : 1;
  if (!from || !to || from > to) return;
  const totals = `
    count(*) items, sum(revenue) revenue, sum(estimate) estimated, count(estimate) estimates,
    sum(legacy) legacy, sum(actual) actual, count(actual) recorded`;
  const { results } = await db
    .prepare(
      `
    WITH lines AS (
      SELECT o.id, o.reference, o.created,
        json_extract(l.value,'$.item.productId') product,
        json_extract(l.value,?) name,
        json_extract(l.value,'$.cents') revenue,
        json_extract(e.value,'$.cents') estimate,
        o.materialEstimates IS NULL legacy,
        json_extract(a.value,'$.cents') actual
      FROM "order" o
      JOIN json_each(o.snapshot,'$.lines') l
      LEFT JOIN json_each(o.materialEstimates) e
        ON json_extract(e.value,'$.itemId')=json_extract(l.value,'$.item.id')
      LEFT JOIN json_each(o.materialActuals) a
        ON json_extract(a.value,'$.itemId')=json_extract(l.value,'$.item.id')
      WHERE o.created>=? AND o.created<? AND o.reference IS NOT NULL AND o.total IS NOT NULL
    ), selection AS (
      SELECT * FROM lines WHERE ?='' OR product=?
    ), jobs AS (
      SELECT 'order' kind,id, reference label, created, ${totals}
      FROM selection GROUP BY id
      HAVING ?=0 OR count(actual)<count(*)
      ORDER BY created DESC,id DESC LIMIT ? OFFSET ?
    )
    SELECT 'product' kind,product id,max(name) label,max(created) created, ${totals}
      FROM lines GROUP BY product
    UNION ALL SELECT 'total', '', '', '', ${totals} FROM selection
    UNION ALL SELECT * FROM jobs
  `,
    )
    .bind(
      "$.name." + locale,
      from.toUTC().toISO(),
      to.plus({ days: 1 }).toUTC().toISO(),
      product,
      product,
      Number(missing),
      pageSize + 1,
      (page - 1) * pageSize,
    )
    .all<MarginRow>();
  const products = results
    .filter((row) => row.kind === "product")
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  return {
    filter: { from: from.toISODate()!, to: to.toISODate()!, product },
    missing,
    page,
    products,
    total: results.find((row) => row.kind === "total")!,
    orders: results.filter((row) => row.kind === "order"),
  };
}
