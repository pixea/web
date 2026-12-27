import { z } from "zod";
import type { Snapshot } from "../model";
import type { Issued, Position } from "./model";

const cents = z.int().min(0).max(2147483647);
const id = z.string().min(1).max(256);
export const allocation = z.strictObject({
  version: z.literal(1),
  products: z.array(
    z.strictObject({
      itemId: id,
      productId: id,
      cents: cents.positive(),
    }),
  ),
  deliveryCents: cents,
  paymentCents: cents,
});
export type Allocation = z.infer<typeof allocation>;

export type Target = { label: string; cents: number } & (
  | { kind: "product"; itemId: string; productId: string }
  | { kind: "delivery" | "payment" }
);

export function distribute(
  rows: Target[],
  split: Allocation,
  reduction: number,
) {
  const byItem = new Map(split.products.map((part) => [part.itemId, part]));
  const lines: Position[] = [];
  if (byItem.size !== split.products.length) throw Error("Duplicate item");
  for (const row of rows) {
    let value: number;
    if (row.kind === "product") {
      const part = byItem.get(row.itemId);
      if (!part) continue;
      if (row.productId !== part.productId) throw Error("Wrong product");
      value = part.cents;
      byItem.delete(row.itemId);
    } else {
      value =
        row.kind === "delivery" ? split.deliveryCents : split.paymentCents;
    }
    if (!value) continue;
    if (value > row.cents) throw Error("Excess credit");
    row.cents -= value;
    lines.push({
      label: row.label,
      quantity: 1,
      grossCents: -value,
      discountCents: 0,
    });
  }
  if (
    byItem.size ||
    (split.deliveryCents && !rows.some((row) => row.kind === "delivery")) ||
    (split.paymentCents && !rows.some((row) => row.kind === "payment")) ||
    lines.reduce((sum, line) => sum - line.grossCents, 0) !== reduction
  )
    throw Error("Check credit allocation");
  return lines;
}

export function remaining(order: Snapshot, supply: Issued, history: Issued[]) {
  const positions = supply.snapshot.lines;
  const seen = new Set<string>();
  const rows: Target[] = order.lines.map(({ item, cents }, index) => {
    const itemId = id.parse(item.id);
    const productId = id.parse(item.productId);
    if (seen.has(itemId) || positions[index]?.grossCents !== cents)
      throw Error("Check supplied items");
    seen.add(itemId);
    const prefix = order.lines.length > 1 ? String(index + 1) + ". " : "";
    return {
      kind: "product",
      itemId,
      productId,
      cents,
      label: prefix + positions[index].label,
    };
  });
  for (const [kind, cents] of [
    ["delivery", order.deliveryFee],
    ["payment", order.paymentFee],
  ] as const) {
    if (!cents) continue;
    const position = positions[rows.length];
    if (position?.grossCents !== cents) throw Error("Check supplied fees");
    rows.push({ kind, label: position.label, cents });
  }
  if (rows.length !== positions.length) throw Error("Check supplied lines");
  for (const doc of history) {
    if (doc.kind !== "correction") continue;
    if (doc.originalId !== supply.id) throw Error("Wrong original");
    distribute(
      rows,
      allocation.parse(doc.snapshot.allocation),
      -doc.grossCents,
    );
  }
  return rows.filter((row) => row.cents > 0);
}
