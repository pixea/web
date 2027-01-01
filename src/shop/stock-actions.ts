"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { changeStock, type StockChange } from "./stock";

export async function changeStockAction(change: StockChange) {
  const user = (await auth())?.user;
  if (!can(user, "backOffice") || !user.id) return false;
  const saved = await changeStock(getDb().$client, change, user.id);
  revalidatePath("/[locale]/materials", "page");
  revalidatePath("/[locale]/orders/production", "page");
  return saved;
}
