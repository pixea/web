"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { anonymous, reviewResponse } from "@/shop/feedback";

export async function review(
  orderId: string,
  revision: number,
  _state: "invalid" | "changed" | null,
  form: FormData,
) {
  const user = (await auth())?.user;
  if (user?.role !== "admin" || !user.id) return "changed" as const;
  const action = form.get("action");
  if (action !== "publish" && action !== "hide") return "invalid" as const;
  const excerpt =
    action === "publish" ? String(form.get("excerpt") ?? "").trim() : null;
  if (excerpt !== null && !anonymous(excerpt)) return "invalid" as const;
  const result = await reviewResponse(
    getDb().$client,
    user.id,
    orderId,
    revision,
    excerpt,
  );
  if (!result) return "changed" as const;
  revalidatePath("/[locale]/contact", "page");
  revalidatePath("/[locale]/orders/feedback", "page");
  revalidatePath("/[locale]/receipt/[id]", "page");
  return null;
}
