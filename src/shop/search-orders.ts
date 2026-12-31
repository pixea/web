"use server";
import { auth } from "@/auth";
import getDb from "@/db";
import { lookup } from "@/shop/order-lookup";

export async function findOrders(input: string, page = 0) {
  if (
    (await auth())?.user.role !== "admin" ||
    typeof input !== "string" ||
    input.length > 254
  )
    return [];
  return lookup(getDb().$client, input, page);
}
