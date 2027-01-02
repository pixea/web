import type { Order } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import type { Delivery, Payment } from "./model";
import { sequence, stages, type Status } from "./sequence.ts";

/* The order list staff work from: one tab per stage, filters and details. */

export const tabs = ["open", ...sequence, "cancelled", "any"] as const;
export type Tab = (typeof tabs)[number];
export const payments = ["paid", "unpaid", "collection"] as const;
export type Filters = {
  tab: Tab;
  product?: string;
  /** One account. */
  customer?: string;
  delivery?: string;
  payment?: (typeof payments)[number];
};
export const listSize = 40;

export type ListRow = {
  id: string;
  reference: string;
  status: Status;
  revision: number;
  cancelled: boolean;
  created: string;
  total: number;
  paid: boolean;
  payment: Payment | null;
  delivery: Delivery | null;
  name: string;
  product: string;
  size: number[] | null;
  /** Prints or pieces over the whole order. */
  pieces: number;
  /** Positions beyond the first one. */
  more: number;
  photo: boolean;
  correction: "waiting" | "submitted" | null;
};

const accepted =
  "o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL";

function where({ tab, product, customer, delivery, payment }: Filters) {
  const sql = [accepted];
  const params: string[] = [];
  if (tab === "any") sql.push("1");
  else if (tab === "cancelled") sql.push("o.cancelledAt IS NOT NULL");
  else {
    sql.push("o.cancelledAt IS NULL");
    if (tab === "open")
      sql.push(`o.status IN (${stages.map((stage) => `'${stage}'`).join()})`);
    else {
      sql.push("o.status=?");
      params.push(tab);
    }
  }
  if (product) {
    sql.push(
      "EXISTS (SELECT 1 FROM json_each(o.snapshot,'$.lines') l WHERE json_extract(l.value,'$.item.productId')=?)",
    );
    params.push(product);
  }
  if (customer) {
    sql.push("o.userId=?");
    params.push(customer);
  }
  if (delivery) {
    sql.push("json_extract(o.snapshot,'$.checkout.delivery')=?");
    params.push(delivery);
  }
  if (payment === "paid") sql.push("o.paid=1");
  if (payment === "unpaid") sql.push("o.paid=0");
  if (payment === "collection")
    sql.push("json_extract(o.snapshot,'$.checkout.payment')='collection'");
  return { sql: sql.join(" AND "), params };
}

export async function orderList(
  db: D1Database,
  filters: Filters,
  locale: Locales,
  { page = 1, size = listSize, corrections = false, now = Date.now() } = {},
) {
  const { sql, params } = where(filters);
  const closed = ["delivered", "cancelled", "any"].includes(filters.tab);
  const sort = (table: string) =>
    closed
      ? `${table}.created DESC,${table}.id DESC`
      : `CASE ${table}.status ${stages.map((stage, i) => `WHEN '${stage}' THEN ${i}`).join(" ")} END,${table}.created,${table}.id`;
  const language = locale === "sk" ? "sk" : "en";
  const first = "json_extract(o.snapshot,'$.lines[0]";
  // Details are read for one page only, never for every order.
  const { results } = await db
    .prepare(
      `WITH page AS MATERIALIZED (
        SELECT o.id FROM "order" o WHERE ${sql} ORDER BY ${sort("o")} LIMIT ? OFFSET ?
      )
      SELECT o.id,o.reference,o.status,o.revision,o.cancelledAt IS NOT NULL cancelled,o.created,o.total,o.paid,
        json_extract(o.snapshot,'$.checkout.payment') payment,
        json_extract(o.snapshot,'$.checkout.delivery') delivery,
        coalesce(nullif(json_extract(o.snapshot,'$.checkout.recipient'),''),o.email) name,
        ${first}.name.${language}') product,
        ${first}.item.size.dimensions') size,
        (SELECT coalesce(sum(json_extract(l.value,'$.quantity')),0)
          FROM json_each(o.snapshot,'$.lines') l) pieces,
        coalesce(json_array_length(o.snapshot,'$.lines'),1)-1 more,
        coalesce(${first}.item.files.items[0].hasThumbnail'),0)
          AND (o.photoHold OR o.photoExpires IS NULL OR o.photoExpires>?) photo,
        ${
          corrections && !closed
            ? `(SELECT CASE WHEN submittedAt IS NULL THEN 'waiting' ELSE 'submitted' END
              FROM orderCorrection WHERE orderId=o.id ORDER BY version DESC LIMIT 1)`
            : "NULL"
        } correction
      FROM page JOIN "order" o USING(id) ORDER BY ${sort("o")}`,
    )
    .bind(...params, size + 1, (page - 1) * size, now)
    .all<
      Omit<ListRow, "size" | "cancelled" | "paid" | "photo"> & {
        size: string | null;
        cancelled: number;
        paid: number;
        photo: number;
      }
    >();
  return {
    rows: results.slice(0, size).map((row): ListRow => ({
      ...row,
      cancelled: !!row.cancelled,
      paid: !!row.paid,
      photo: !!row.photo,
      size: row.size ? JSON.parse(row.size) : null,
    })),
    next: results.length > size,
  };
}

/** How many open orders are in each stage. Finished ones only keep growing,
 *  so nobody needs their number. */
export async function stageCounts(
  db: D1Database,
  filters: Omit<Filters, "tab"> = {},
) {
  const { sql, params } = where({ ...filters, tab: "open" });
  const { results } = await db
    .prepare(
      `SELECT o.status,count(*) n FROM "order" o WHERE ${sql} GROUP BY o.status`,
    )
    .bind(...params)
    .all<{ status: Order["status"]; n: number }>();
  const counts: Partial<Record<Tab, number>> = { open: 0 };
  for (const { status, n } of results) {
    counts[status] = n;
    counts.open! += n;
  }
  return counts;
}

/** The orders before and after this one among those still open. */
export async function neighbours(
  db: D1Database,
  { id, created }: { id: string; created: string },
) {
  const open = where({ tab: "open" }).sql;
  const [previous, next] = await db.batch<{ id: string }>([
    db
      .prepare(
        `SELECT o.id FROM "order" o WHERE ${open} AND (o.created,o.id)<(?,?) ORDER BY o.created DESC,o.id DESC LIMIT 1`,
      )
      .bind(created, id),
    db
      .prepare(
        `SELECT o.id FROM "order" o WHERE ${open} AND (o.created,o.id)>(?,?) ORDER BY o.created,o.id LIMIT 1`,
      )
      .bind(created, id),
  ]);
  return { previous: previous.results[0]?.id, next: next.results[0]?.id };
}

/** What this customer has ordered so far, this order included. */
export async function customerFacts(
  db: D1Database,
  { userId, email }: Pick<Order, "userId" | "email">,
) {
  return (await db
    .prepare(
      `SELECT count(*) orders,coalesce(sum(CASE WHEN o.paid=1 THEN coalesce(o.settledCents,o.total) END),0) paid
      FROM "order" o WHERE ${accepted} AND o.cancelledAt IS NULL AND ${userId ? "o.userId=?" : "o.email=?"}`,
    )
    .bind(userId ?? email)
    .first<{ orders: number; paid: number }>())!;
}
