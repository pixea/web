import { desc, sql } from "drizzle-orm";
import { products } from "../../db/schema.ts";

/** The order staff dragged the products into. New ones come first. */
export const shopOrder = [
  sql`${products.position} IS NOT NULL`,
  products.position,
  desc(products.created),
  products.id,
];

/** Leaves the editing version of every product alone. */
export async function arrange(db: D1Database, ids: string[]) {
  const [count] = await db.batch([
    db
      .prepare(
        "SELECT count(*) n FROM product WHERE id IN (SELECT value FROM json_each(?))",
      )
      .bind(JSON.stringify(ids)),
    db
      .prepare(
        `UPDATE product SET position=(SELECT key FROM json_each(?1) WHERE value=product.id)
        WHERE id IN (SELECT value FROM json_each(?1))`,
      )
      .bind(JSON.stringify(ids)),
  ]);
  return (count.results[0] as { n: number }).n === ids.length;
}

export type Sales = {
  pieces: number;
  cents: number;
  /** The size sold most, in millimetres. */
  size: number[];
  sizePieces: number;
};

/** What was sold in the last days, per product, without cancelled orders. */
export async function productSales(
  db: D1Database,
  days = 30,
  now = Date.now(),
) {
  const { results } = await db
    .prepare(
      `SELECT json_extract(l.value,'$.item.productId') product,
        json_extract(l.value,'$.item.size.dimensions') size,
        sum(json_extract(l.value,'$.quantity')) pieces,
        sum(json_extract(l.value,'$.cents')) cents
      FROM "order" o JOIN json_each(o.snapshot,'$.lines') l
      WHERE o.created>=? AND o.cancelledAt IS NULL AND o.reference IS NOT NULL
      GROUP BY 1,2 ORDER BY pieces DESC`,
    )
    .bind(new Date(now - days * 86_400_000).toISOString())
    .all<{ product: string; size: string; pieces: number; cents: number }>();
  const sales: Record<string, Sales> = {};
  for (const { product, size, pieces, cents } of results) {
    const entry = (sales[product] ??= {
      pieces: 0,
      cents: 0,
      size: size ? JSON.parse(size) : [],
      sizePieces: pieces,
    });
    entry.pieces += pieces;
    entry.cents += cents;
  }
  return sales;
}
