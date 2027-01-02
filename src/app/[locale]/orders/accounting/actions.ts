"use server";
import { revalidatePath } from "next/cache";
import { exportEdition, sendEdition } from "@/shop/accounting/export";

export async function exportMonth(period: string, revision: string) {
  return exportEdition(period, revision);
}

export async function markMonthSent(period: string, revision: string | null) {
  const saved = await sendEdition(period, revision);
  revalidatePath("/[locale]/orders/accounting", "page");
  return saved;
}
