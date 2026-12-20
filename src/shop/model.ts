import { z } from "zod";
import { materialSchema, type ShoppingCartItem } from "@/db/validation";
import type { Quote } from "./pricing";

export const methods = ["zbox", "pickup", "courier", "post"] as const;
const field = z.string().trim().min(1).max(150);
export const checkoutSchema = z
  .object({
    name: field,
    email: z.email().max(254).toLowerCase(),
    phone: z
      .string()
      .trim()
      .regex(/^[+\d][\d ()-]{5,23}$/),
    delivery: z.enum(methods),
    payment: z.enum(["transfer", "cod"]),
    destination: field.optional(),
    address: z
      .object({
        street: field,
        additional: z.string().max(150),
        city: field,
        zip: field,
        country: field,
      })
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (
      v.delivery === "courier"
        ? !v.address || v.destination
        : !v.destination || v.address
    )
      ctx.addIssue({ code: "custom", message: "Missing destination" });
  });
export type Checkout = z.infer<typeof checkoutSchema>;
export const statuses = [
  "new",
  "processed",
  "prepared",
  "delivery",
  "delivered",
] as const;
export type Status = (typeof statuses)[number];
export const materialsSchema = z.array(materialSchema).min(1).max(100);
export type Snapshot = {
  lines: (Quote & {
    id: string;
    source?: ShoppingCartItem["source"];
    actual: z.infer<typeof materialsSchema> | null;
    discount: number;
  })[];
  checkout: Checkout;
  fees: { shipping: number; cod: number };
  bank?: { name: string; iban: string };
  locale: "en" | "sk";
  notes: { date: string; text: string }[];
};
export const rewardSchema = z.object({
  values: z.array(z.number().int().min(1).max(90)).max(15),
  threshold: z.number().int().min(0).max(100000000),
});
export type Reward = z.infer<typeof rewardSchema>;

export function rewardFor(
  settings: Reward,
  total: number,
  random = Math.random,
) {
  if (total <= settings.threshold || !settings.values.length) return 0;
  return settings.values[Math.floor(random() * settings.values.length)];
}
export function totals(
  lines: { price: number; galleryOffer?: Quote["galleryOffer"] }[],
  shipping: number,
  cod: number,
  percent: number,
) {
  // Gallery prices already include their offer. Rewards only apply to other lines.
  const discounts = lines.map((l) =>
    l.galleryOffer ? 0 : Math.round((l.price * percent) / 100),
  );
  const subtotal = lines.reduce((sum, l) => sum + l.price, 0);
  const discount = discounts.reduce((sum, d) => sum + d, 0);
  return {
    subtotal,
    discount,
    discounts,
    total: subtotal + shipping + cod - discount,
  };
}
