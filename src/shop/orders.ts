import { and, eq, or } from "drizzle-orm";
import db from "@/db";
import { orders } from "@/db/schema";
import { customer } from "./bag";

export async function readOrder(id: string, staff = false) {
  const { user, email, owner } = await customer();
  if (staff && user?.role !== "admin") return;
  // An unverified guest receipt is restricted to that submitting browser.
  const access = staff
    ? undefined
    : or(
        email ? eq(orders.email, email) : undefined,
        owner ? eq(orders.owner, owner) : undefined,
      );
  if (!staff && !access) return;
  const order = await db().query.orders.findFirst({
    where: and(eq(orders.id, id), access),
  });
  return order?.snapshot.lines ? order : undefined;
}
