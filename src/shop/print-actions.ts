"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  finishPrinting,
  finishReprint,
  movePrinted,
  reopenPrinting,
  reportSpoiled,
  startPrinting,
} from "./print-progress";
import type { JobKey, Report } from "./print-queue";

const id = z.string().min(1).max(100);
const key = z.object({ orderId: id, itemId: id });
const report = key.extend({
  photo: id.nullable(),
  copies: z.number(),
  reason: z.string().max(1000),
});
const refresh = () => revalidatePath("/[locale]/orders", "layout");

export async function startPrints(keys: JobKey[], locale: string) {
  const parsed = z.array(key).max(100).safeParse(keys);
  if (!parsed.success) return { error: "changed" as const, references: [] };
  const result = await startPrinting(
    parsed.data,
    locale === "sk" ? "sk" : "en",
  );
  refresh();
  return result;
}

export async function finishPrint(job: JobKey) {
  const parsed = key.safeParse(job);
  const result = parsed.success && (await finishPrinting(parsed.data));
  refresh();
  return result;
}

export async function movePrintedOrder(orderId: string) {
  const result = id.safeParse(orderId).success && (await movePrinted(orderId));
  refresh();
  return result;
}

export async function reopenPrint(job: JobKey) {
  const parsed = key.safeParse(job);
  const result = parsed.success && (await reopenPrinting(parsed.data));
  refresh();
  return result;
}

export async function reportPrint(input: Report) {
  const parsed = report.safeParse(input);
  const result = parsed.success && (await reportSpoiled(parsed.data));
  refresh();
  return result;
}

export async function finishReprintAction(misprint: string) {
  const result =
    id.safeParse(misprint).success && (await finishReprint(misprint));
  refresh();
  return result;
}
