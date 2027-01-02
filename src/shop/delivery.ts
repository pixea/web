import { billing } from "./invoices/model.ts";
import { enabled } from "./invoices/ledger.ts";
import { z } from "zod";
import { EMAIL, PHONE, POSTCODE, whole } from "./contact.ts";
import type { Details, Shipping } from "./model";

const text = z.string().trim().min(1).max(160);
const fee = z.int().min(0).max(100000);
const rate = z.object({ fee, collection: fee.optional() });
const address = z.object({
  street: text,
  additional: z.string().trim().max(100).default(""),
  city: text,
  zip: z.string().trim().regex(whole(POSTCODE)),
});
const settings = z.object({
  courier: rate.optional(),
  zbox: rate.optional(),
  points: z.array(z.object({ id: text, label: text })).catch([]),
  suggestions: z.array(address).catch([]),
});
const contact = z.object({
  recipient: text.optional(),
  unpriced: z.boolean().optional(),
  billing: billing.optional(),
  email: z
    .email({ pattern: whole(EMAIL) })
    .max(254)
    .toLowerCase(),
  phone: z.string().trim().max(32).regex(whole(PHONE)),
  payment: z.enum(["transfer", "collection"]),
});
const input = z.discriminatedUnion("delivery", [
  contact
    .omit({ recipient: true, unpriced: true })
    .extend({ delivery: z.literal("personal"), point: text }),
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
    if (data.zbox || data.courier)
      return {
        ...data,
        transfer,
        ...(enabled(process.env) && { billing: true }),
      };
  } catch {
    return;
  }
}

export function deliveryFees(
  config: Shipping,
  delivery: Details["delivery"],
  payment: Details["payment"],
) {
  const method = config[delivery];
  if (!method || (payment === "transfer" && !config.transfer)) return;
  const paymentFee = payment === "collection" ? method.collection : 0;
  if (paymentFee === undefined) return;
  return { deliveryFee: method.fee, paymentFee };
}

export function shippingQuote(config: Shipping, raw: unknown) {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return;
  const d = parsed.data;
  if (Boolean(config.billing) !== Boolean(d.billing)) return;
  if (
    config.recipientRequired &&
    d.delivery !== "personal" &&
    !/^\S+\s+\S+/u.test(d.recipient ?? "")
  )
    return;
  // The courier would ask the client for the money.
  if (d.delivery !== "personal" && d.unpriced && d.payment === "collection")
    return;
  const fees = deliveryFees(config, d.delivery, d.payment);
  if (!fees) return;
  if (
    d.delivery === "zbox" &&
    d.payment === "collection" &&
    config.points.find((p) => p.id === d.point)?.noCod
  )
    return;
  const bank = d.payment === "transfer" ? merchant() : undefined;
  if (d.payment === "transfer" && !bank) return;
  const destination =
    d.delivery !== "courier"
      ? (d.delivery === "personal" ? config.locations : config.points)?.find(
          (p) => p.id === d.point,
        )?.label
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
    d.delivery !== "courier"
      ? { ...d, address: { street: "", city: "", zip: "", additional: "" } }
      : { ...d, point: "" };
  return {
    checkout,
    destination,
    ...fees,
    bank,
    ...(config.billing && { invoicePolicy: "PX-SK-1" as const }),
  };
}
