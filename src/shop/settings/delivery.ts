"use server";
import { can } from "@/lib/acl";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { deliverySettings } from "@/db/schema";

const price = z
  .string()
  .trim()
  .regex(/^\d{1,3}([.,]\d{1,2})?$/)
  .transform((v) => Math.round(Number(v.replace(",", ".")) * 100));
const form = z.object({
  dpd: price,
  packeta: price,
  cod: price,
  locations: z
    .string()
    .max(8000)
    .transform((s) =>
      s
        .split("\n")
        .map((v) => v.trim())
        .filter(Boolean),
    )
    .pipe(
      z
        .array(z.string().max(160))
        .min(1)
        .max(50)
        .refine((a) => new Set(a).size === a.length),
    ),
});
export async function saveDelivery(_state: string, data: FormData) {
  if (!can((await auth())?.user, "backOffice")) return "error";
  const result = form.safeParse(Object.fromEntries(data));
  if (!result.success) return "invalid";
  await getDb()
    .insert(deliverySettings)
    .values({ id: 1, ...result.data })
    .onConflictDoUpdate({ target: deliverySettings.id, set: result.data });
  revalidatePath("/[locale]/shop-details", "page");
  return "saved";
}
