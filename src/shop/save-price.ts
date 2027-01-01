"use server";

import { can } from "@/lib/acl";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { savePrice } from "@/shop/customer-prices";

export async function saveCustomerPrice(
  userId: string,
  productId: string,
  revision: string | null,
  _state: "invalid" | "stale" | "saved" | null,
  form: FormData,
) {
  const actor = (await auth())?.user;
  if (!can(actor, "backOffice") || !actor.id) return "stale" as const;
  const value = String(form.get("percent") ?? "");
  const remove = form.get("action") === "remove";
  if (!remove && !/^[1-9]\d?$/.test(value)) return "invalid" as const;
  const saved = await savePrice(
    getDb().$client,
    actor.id,
    userId,
    productId,
    revision,
    remove ? null : Number(value),
  );
  if (!saved) return "stale" as const;
  revalidatePath("/[locale]/users/[id]", "page");
  revalidatePath("/[locale]/order", "page");
  revalidatePath("/[locale]/order/item/[id]", "page");
  return "saved" as const;
}
