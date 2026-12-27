"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { reviewTransfer } from "@/shop/transfer-review";

export async function review(
  id: string,
  version: number,
  kind: "note" | "close",
  text: string,
) {
  const user = (await auth())?.user;
  if (user?.role !== "admin" || !user.id) return false;
  const saved = await reviewTransfer(
    getDb().$client,
    id,
    user.id,
    version,
    kind,
    text,
  );
  revalidatePath("/[locale]/orders", "layout");
  return saved;
}
