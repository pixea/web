import { z } from "zod";
import type { Details, Shipping } from "./model";

const text = z.string().trim().min(1).max(160);
const fee = z.int().min(0).max(100000);
const rate = z.object({ fee, collection: fee.optional() });
const address = z.object({
  street: text,
  additional: z.string().trim().max(100).default(""),
  city: text,
  zip: z
    .string()
    .trim()
    .regex(/^\d{3} ?\d{2}$/),
});
const settings = z.object({
  courier: rate.optional(),
  zbox: rate.optional(),
  points: z.array(z.object({ id: text, label: text })).default([]),
  suggestions: z.array(address).default([]),
});
const contact = z.object({
  email: z.email().max(254).toLowerCase(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d ()-]+$/)
    .max(32)
    .refine((value) => /^\d{7,15}$/.test(value.replace(/\D/g, ""))),
  payment: z.enum(["transfer", "collection"]),
});
const input = z.discriminatedUnion("delivery", [
  contact.extend({ delivery: z.literal("zbox"), point: text }),
  contact.extend({ delivery: z.literal("courier"), address }),
]);

export function merchant() {
  const name = process.env.PIXEA_BENEFICIARY?.trim();
  const iban = process.env.PIXEA_IBAN?.replace(/\s/g, "").toUpperCase();
  if (!name || name.length > 70 || !iban || !/^SK\d{22}$/.test(iban)) return;
  const digits = iban.slice(4) + "2820" + iban.slice(2, 4);
  if ([...digits].reduce((r, n) => (10 * r + Number(n)) % 97, 0) === 1)
    return { name, iban };
}

export function shipping(): Shipping | undefined {
  try {
    const data = settings.parse(JSON.parse(process.env.PIXEA_SHIPPING ?? "{}"));
    const transfer = !!merchant();
    if (
      !data.points.length ||
      new Set(data.points.map((p) => p.id)).size !== data.points.length
    )
      delete data.zbox;
    if (!transfer) {
      if (data.courier?.collection === undefined) delete data.courier;
      if (data.zbox?.collection === undefined) delete data.zbox;
    }
    if (data.zbox || data.courier) return { ...data, transfer };
  } catch {
    return;
  }
}

export function shippingQuote(config: Shipping, raw: unknown) {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return;
  const d = parsed.data;
  const method = config[d.delivery];
  if (!method) return;
  const bank = d.payment === "transfer" ? merchant() : undefined;
  if (d.payment === "transfer" && (!config.transfer || !bank)) return;
  const paymentFee = d.payment === "collection" ? method.collection : 0;
  if (paymentFee === undefined) return;
  const destination =
    d.delivery === "zbox"
      ? config.points.find((p) => p.id === d.point)?.label
      : [
          d.address.street,
          d.address.additional,
          d.address.zip + " " + d.address.city,
          "SK",
        ]
          .filter(Boolean)
          .join(", ");
  if (!destination) return;
  const checkout: Details =
    d.delivery === "zbox"
      ? { ...d, address: { street: "", city: "", zip: "", additional: "" } }
      : { ...d, point: "" };
  return { checkout, destination, deliveryFee: method.fee, paymentFee, bank };
}
