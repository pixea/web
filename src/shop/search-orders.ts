"use server";
import { can } from "@/lib/acl";
import { auth } from "@/auth";
import getDb from "@/db";
import { lookup } from "@/shop/order-lookup";

export async function findOrders(input: string, page = 0) {
  if (
    !can((await auth())?.user, "backOffice") ||
    typeof input !== "string" ||
    input.length > 254
  )
    return [];
  return lookup(getDb().$client, input, page);
}
