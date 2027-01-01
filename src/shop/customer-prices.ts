import { adminAccess } from "../db/permissions.ts";
import type { Product } from "@/db/schema";
import type { ShoppingCartItem } from "@/db/validation";
import { quoteItem } from "../utils/pricing.ts";
import { estimateMaterials } from "./materials.ts";

export type CustomerPrice = {
  productId: string;
  percent: number;
  revision: string;
};
export const matchingPrices = `
  SELECT c.productId,c.percent,c.revision FROM customerPrice c
  JOIN user u ON u.id=c.userId AND u.emailVerified IS NOT NULL
  WHERE c.userId=? AND c.productId IN (SELECT value FROM json_each(?))
  ORDER BY c.productId`;

export function productIds(items?: ShoppingCartItem[]) {
  return JSON.stringify([
    ...new Set(items?.map((item) => item.productId).filter(Boolean)),
  ]);
}

export async function customerPrices(
  db: D1Database,
  user: string,
  items: ShoppingCartItem[],
) {
  const rows = await db
    .prepare(matchingPrices)
    .bind(user, productIds(items))
    .all<CustomerPrice>();
  return rows.results;
}

export const priceSnapshot = `SELECT json_group_array(json_array(productId,percent,revision)) FROM (${matchingPrices})`;

export function priceKey(prices: CustomerPrice[]) {
  return JSON.stringify(
    prices.map(({ productId, percent, revision }) => [
      productId,
      percent,
      revision,
    ]),
  );
}

export async function savePrice(
  db: D1Database,
  staff: string,
  user: string,
  product: string,
  revision: string | null,
  percent: number | null,
) {
  if (
    !user ||
    !product ||
    !staff ||
    (percent !== null &&
      (!Number.isInteger(percent) || percent < 1 || percent > 99))
  )
    return false;
  const allowed = `EXISTS (SELECT 1 FROM user WHERE id=? AND ${adminAccess})`;
  if (percent === null) {
    const removed = await db
      .prepare(
        `DELETE FROM customerPrice WHERE userId=? AND productId=? AND revision=? AND ${allowed}`,
      )
      .bind(user, product, revision, staff)
      .run();
    return removed.meta.changes === 1;
  }
  const created = await db
    .prepare(
      `
    INSERT INTO customerPrice(userId,productId,percent,revision,changedBy)
    SELECT ?,?,?,?,? WHERE ${allowed}
      AND EXISTS (SELECT 1 FROM user WHERE id=? AND emailVerified IS NOT NULL)
      AND EXISTS (SELECT 1 FROM product WHERE id=? AND status='active')
      AND (SELECT revision FROM customerPrice WHERE userId=? AND productId=?) IS ?
    ON CONFLICT(userId,productId) DO UPDATE SET percent=excluded.percent,
      revision=excluded.revision,changedBy=excluded.changedBy,changedAt=excluded.changedAt`,
    )
    .bind(
      user,
      product,
      percent,
      crypto.randomUUID(),
      staff,
      staff,
      user,
      product,
      user,
      product,
      revision,
    )
    .run();
  return created.meta.changes === 1;
}

export function reduction(cents: number, percent: number, previous = 0) {
  return (
    Math.round(((previous + cents) * percent) / 100) -
    Math.round((previous * percent) / 100)
  );
}

export function agreementLine(
  product: Product,
  item: ShoppingCartItem,
  items: ShoppingCartItem[],
  cents: number,
  rate: number,
) {
  let previous = 0;
  for (const entry of items) {
    if (entry.id === item.id) break;
    if (entry.productId !== product.id) continue;
    const quote = quoteItem(product, entry);
    if (quote.ok) previous += quote.cents;
  }
  return cents - reduction(cents, rate, previous);
}

export function priceExample(
  product: Product,
  size: number,
  options: string[],
  quantity: number,
  percent: number,
) {
  const dimensions = product.size.options[size]?.dimensions;
  const perPhoto = product.files.piecePerFile !== false;
  const count = Math.max(1, product.files.min ?? 1);
  if (
    !dimensions ||
    !Number.isInteger(quantity) ||
    quantity < (perPhoto ? count : 1) ||
    quantity > 999 ||
    count > 1000
  )
    return;
  const item = {
    id: "preview",
    productId: product.id,
    size: { dimensions: [dimensions[0], dimensions[1]] as [number, number] },
    configuration: product.configuration.map((field, i) => ({
      id: field.id,
      value:
        field.type === "textarea" ? field.default || "…" : (options[i] ?? ""),
    })),
    files: {
      pieces: quantity,
      items: Array.from({ length: count }, (_, i) => ({
        id: String(i),
        name: "",
        size: 1,
        s3Key: "",
        hasThumbnail: false,
        pieces: perPhoto && i === 0 ? quantity - count + 1 : 1,
      })),
    },
  };
  const cost = estimateMaterials(product.materialRules, item, quantity)?.cents;
  const quote = quoteItem(product, item);
  const gross = quote.ok ? quote.cents : undefined;
  const net =
    gross !== undefined &&
    Number.isInteger(percent) &&
    percent >= 1 &&
    percent <= 99
      ? gross - reduction(gross, percent)
      : undefined;
  return { gross, net, cost };
}
