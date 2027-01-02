import type { products } from "../../db/schema.ts";

type Product = typeof products.$inferSelect;
/** Everything staff edit. Hiding and the place in the shop are not history. */
const parts = [
  "name",
  "slug",
  "description",
  "image",
  "files",
  "size",
  "configuration",
  "pricing",
  "materialRules",
] as const satisfies readonly (keyof Product)[];
export type Part = (typeof parts)[number];
type Value = Partial<Record<Part, unknown>>;

export const snapshot = (product: Product): Value =>
  Object.fromEntries(parts.map((key) => [key, product[key] ?? null]));

/** Keeps the saved product, unless it is not the one being replaced. */
export const keepVersion = (
  db: D1Database,
  product: Product,
  userId: string,
  now = Date.now(),
) =>
  db
    .prepare(
      `INSERT INTO productVersion(productId,value,changedBy,changedAt)
      SELECT id,?,?,? FROM product WHERE id=? AND updated=?`,
    )
    .bind(
      JSON.stringify(snapshot(product)),
      userId,
      now,
      product.id,
      product.updated,
    );

/** The same text whatever order the fields were saved in. */
const stable = (value: unknown) =>
  JSON.stringify(value, (_, part) =>
    part && typeof part === "object" && !Array.isArray(part)
      ? Object.fromEntries(
          Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : part,
  );

export type Version = {
  id: number;
  at: number;
  by: string | null;
  /** What the change that replaced this version touched. */
  changed: Part[];
};

export async function productHistory(
  db: D1Database,
  product: Product,
): Promise<Version[]> {
  const { results } = await db
    .prepare(
      `SELECT v.id,v.value,v.changedAt at,coalesce(u.name,u.email) "by" FROM productVersion v
      LEFT JOIN user u ON u.id=v.changedBy WHERE v.productId=? ORDER BY v.id DESC LIMIT 30`,
    )
    .bind(product.id)
    .all<{ id: number; value: string; at: number; by: string | null }>();
  let newer = snapshot(product);
  return results.flatMap(({ value, ...row }) => {
    const old = JSON.parse(value) as Value;
    const changed = parts.filter(
      (key) => stable(old[key] ?? null) !== stable(newer[key] ?? null),
    );
    newer = old;
    // Saving without a change is not worth a line.
    return changed.length ? { ...row, changed } : [];
  });
}

export async function versionValue(
  db: D1Database,
  productId: string,
  id: number,
) {
  const value = await db
    .prepare("SELECT value FROM productVersion WHERE id=? AND productId=?")
    .bind(id, productId)
    .first<string>("value");
  return value ? (JSON.parse(value) as Value) : undefined;
}
