"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { orders } from "@/db/schema";
import type { Payment } from "@/shop/model";

export async function settleOrder(id: string, method: Payment, cents: number) {
  const user = (await auth())?.user;
  if (
    !user?.id ||
    user.role !== "admin" ||
    typeof id !== "string" ||
    !["transfer", "collection"].includes(method) ||
    !Number.isSafeInteger(cents) ||
    cents <= 0
  )
    return false;

  const settled = await getDb()
    .update(orders)
    .set({
      paid: true,
      settledBy: user.id,
      settledAt: new Date().toISOString(),
      settledCents: cents,
    })
    .where(
      and(
        eq(orders.id, id),
        eq(orders.total, cents),
        eq(orders.paid, false),
        isNull(orders.cancelledAt),
        isNull(orders.settledAt),
        isNull(orders.settledBy),
        isNull(orders.settledCents),
        sql`json_extract(${orders.snapshot}, '$.checkout.payment') = ${method}`,
        sql`json_extract(${orders.snapshot}, '$.total') = ${cents}`,
      ),
    )
    .run();
  revalidatePath("/[locale]/orders", "layout");
  revalidatePath("/[locale]/receipt/[id]", "page");
  return settled.meta.changes === 1;
}
