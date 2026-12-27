"use server";
import { auth } from "@/auth";
import getDb from "@/db";
import { capture } from "@/shop/accounting/month";

export async function exportMonth(period: string, revision: string) {
  const user = (await auth())?.user;
  if (
    user?.role !== "admin" ||
    !user.id ||
    typeof period !== "string" ||
    typeof revision !== "string"
  )
    return null;
  return capture(getDb().$client, user.id, period, revision);
}
