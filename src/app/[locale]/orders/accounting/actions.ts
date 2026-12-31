"use server";
import { exportEdition } from "@/shop/accounting/export";

export async function exportMonth(period: string, revision: string) {
  return exportEdition(period, revision);
}
