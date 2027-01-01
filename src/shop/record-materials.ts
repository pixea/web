"use server";

import { can } from "@/lib/acl";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { orders } from "@/db/schema";
import { findOrder } from "@/shop/orders";
import {
  materialRecord,
  type Material,
  type MaterialRecord,
} from "@/shop/materials";

export async function recordMaterials(
  orderId: string,
  itemId: string,
  expected: MaterialRecord | null,
  entries: Material[],
) {
  if (!can((await auth())?.user, "backOffice")) return "forbidden";
  if (typeof orderId !== "string" || typeof itemId !== "string")
    return "invalid";
  const record = materialRecord(itemId, entries);
  if (!record) return "invalid";
  const order = await findOrder(orderId);
  if (
    !order ||
    order.snapshot.lines.filter((line) => line.item.id === itemId).length !== 1
  )
    return "invalid";
  const previous = order.materialActuals;
  const current = previous?.find((r) => r.itemId === itemId) ?? null;
  if (JSON.stringify(current) !== JSON.stringify(expected)) return "stale";
  const saved = await getDb()
    .update(orders)
    .set({
      materialActuals: [
        ...(previous ?? []).filter((r) => r.itemId !== itemId),
        record,
      ],
    })
    .where(
      and(
        eq(orders.id, orderId),
        previous === null
          ? isNull(orders.materialActuals)
          : eq(orders.materialActuals, previous),
      ),
    )
    .returning({ id: orders.id });
  if (!saved.length) return "stale";
  revalidatePath("/[locale]/orders/[id]", "page");
  revalidatePath("/[locale]/margin", "page");
  return "saved";
}
