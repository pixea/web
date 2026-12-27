import { seller } from "../../lib/seller.ts";
import { z } from "zod";
import {
  allocation,
  distribute,
  remaining,
  type Allocation,
} from "./allocation.ts";
import type { Snapshot } from "../model";
import type { Locales } from "@/i18n/locales";

const text = z
  .string()
  .trim()
  .normalize()
  .min(1)
  .max(160)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
const address = z.object({
  name: text,
  street: text,
  additional: z
    .string()
    .trim()
    .max(100)
    .regex(/^[^\p{Cc}\p{Cf}]*$/u)
    .optional(),
  city: text,
  zip: z
    .string()
    .trim()
    .regex(/^\d{3} ?\d{2}$/),
  country: z.literal("SK"),
});

export const billing = z.discriminatedUnion("type", [
  address.extend({ type: z.literal("private") }),
  address.extend({
    type: z.literal("business"),
    companyId: z.string().regex(/^\d{8}$/),
    taxId: z.string().regex(/^\d{10}$/),
    vatId: z
      .string()
      .regex(/^SK\d{10}$/)
      .optional(),
  }),
]);

export type Billing = z.infer<typeof billing>;

export const terms = {
  sk: {
    supply: "Faktúra",
    advance: "Faktúra k prijatej platbe",
    correction: "Opravná faktúra",
    delivery: "Doprava",
    collection: "Dobierka",
    received: "Preddavok za tlač fotografií",
  },
  en: {
    supply: "Invoice",
    advance: "Advance payment invoice",
    correction: "Corrective invoice",
    delivery: "Delivery",
    collection: "Cash on delivery",
    received: "Advance for photo prints",
  },
};

export type Sale = {
  id: string;
  reference: string;
  revision: number;
  status: string;
  email: string;
  created: string;
  snapshot: string;
  total: number;
  paid: number;
  settledBy: string | null;
  settledAt: string | null;
  settledCents: number | null;
  cancelledAt: number | null;
};

const amount = z.int().min(0).max(2147483647);
export const instruction = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("advance") }),
  z.object({ kind: z.literal("supply"), supplyDate: z.iso.date() }),
  z.object({
    kind: z.literal("correction"),
    originalId: z.string().uuid(),
    previousId: z.string().uuid(),
    total: amount,
    allocation,
    reason: text,
  }),
]);
export type Instruction = z.infer<typeof instruction>;

export type Position = {
  label: string;
  quantity: number;
  grossCents: number;
  discountCents: number;
};

export type Details = {
  version: 1 | 2 | 3;
  allocation?: Allocation;
  archiveThrough?: string;
  agreement?: Snapshot["terms"];
  locale: Locales;
  reference: string;
  seller: Omit<typeof seller, "register"> & { register?: string };
  buyer: Billing;
  email: string;
  structuredDelivery: "outside" | "review" | "verteco";
  orderLines?: Position[];
  vatRate: 23;
  lines: Position[];
  payment: "collection" | "transfer";
  receipt?: { event: string; date: string; cents: number };
  advance?: { number: string; cents: number; vatCents: number };
  original?: {
    number: string;
    grossCents: number;
    revisedCents: number;
    issueDate?: string;
    vatBefore?: number;
    vatAfter?: number;
    reason: string;
  };
};

export type Issued = {
  id: string;
  orderId: string;
  kind: Instruction["kind"];
  number: string;
  event: string;
  originalId: string | null;
  issueDate: string;
  supplyDate: string;
  issuedAt: string;
  grossCents: number;
  netCents: number;
  vatCents: number;
  appliedCents: number;
  balanceCents: number;
  snapshot: Details;
};

const codes = { advance: "Z", supply: "F", correction: "D" };
const date = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Bratislava",
});
export const day = (value: string | number) => date.format(new Date(value));
export const vat = (gross: number) => Math.round((gross * 23) / 123);

function positions(snapshot: Snapshot, locale: Locales): Position[] {
  const lines = snapshot.lines.map((line) => {
    if (
      !line.perPhoto ||
      !line.item.size.dimensions.every((n) => Number.isFinite(n) && n > 0)
    )
      throw Error("Manual review");
    const quantity = line.item.files.items.reduce(
      (sum, file) => sum + (file.pieces ?? line.item.files.pieces ?? 1),
      0,
    );
    if (
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      line.quantity !== quantity
    )
      throw Error("Invalid quantity");
    const grossCents = amount.parse(line.cents);
    const discountCents = amount.parse(
      (line.beforeReward ?? grossCents) -
        grossCents +
        (line.galleryDiscountCents ?? 0),
    );
    return {
      label: [
        text.parse(line.name[locale]),
        line.item.size.dimensions.join(" × ") + " mm",
        ...line.options[locale].map((option) => text.parse(option)),
      ].join(" · "),
      quantity,
      grossCents,
      discountCents,
    };
  });
  const t = terms[locale];
  for (const [label, cents] of [
    [t.delivery, snapshot.deliveryFee],
    [t.collection, snapshot.paymentFee],
  ] as const) {
    if (amount.parse(cents))
      lines.push({ label, quantity: 1, grossCents: cents, discountCents: 0 });
  }
  if (
    !snapshot.lines.length ||
    lines.reduce((sum, line) => sum + line.grossCents, 0) !== snapshot.total
  )
    throw Error("Inconsistent totals");
  return lines;
}

const printable =
  /^[\x20-\x7e\u00a0-\u024f\u0300-\u034f\u038e-\u03a1\u03a3-\u0525\u1e00-\u1efb\u2000-\u2027\u202f-\u205f€№™−]+$/u;

export function structuredRequired(buyer: Billing, issueDate: string) {
  return buyer.type === "business" && issueDate >= "2027-01-01";
}

export function supported(snapshot: Snapshot) {
  if (
    snapshot.invoicePolicy !== "PX-SK-1" ||
    snapshot.terms?.invoiceDelivery !== "pdf-and-paper-v1" ||
    !/^[0-9a-f]{64}$/.test(snapshot.terms.version) ||
    !z.iso.datetime().safeParse(snapshot.terms.accepted).success
  )
    return false;

  try {
    const buyer = billing.parse(snapshot.checkout.billing);
    const fields = [
      buyer.name,
      buyer.street,
      buyer.city,
      buyer.additional || " ",
    ];
    return (
      fields.every((field) => printable.test(field)) &&
      positions(snapshot, snapshot.locale).every(
        (row) => row.label.length <= 360 && printable.test(row.label),
      )
    );
  } catch {
    return false;
  }
}

export function prepare(
  sale: Sale,
  command: Instruction,
  history: Issued[],
  now: number,
  mode?: "verteco",
) {
  const snapshot: Snapshot = JSON.parse(sale.snapshot);
  const { checkout, locale } = snapshot;
  const buyer = billing.parse(checkout.billing);
  const issueDate = day(now);
  if (
    structuredRequired(buyer, issueDate) !== (mode === "verteco") ||
    !supported(snapshot) ||
    !["sk", "en"].includes(locale) ||
    !["transfer", "collection"].includes(checkout.payment) ||
    !["courier", "zbox"].includes(checkout.delivery) ||
    sale.email !== checkout.email ||
    sale.total !== amount.positive().parse(snapshot.total) ||
    !/^\d{10}$/.test(sale.reference) ||
    history.some(
      (doc) =>
        doc.orderId !== sale.id ||
        JSON.stringify({
          ...doc.snapshot.seller,
          register:
            doc.snapshot.version === 1
              ? seller.register
              : doc.snapshot.seller.register,
        }) !== JSON.stringify(seller) ||
        doc.snapshot.email !== sale.email ||
        doc.snapshot.reference !== sale.reference ||
        doc.snapshot.locale !== locale ||
        doc.snapshot.payment !== checkout.payment ||
        JSON.stringify(doc.snapshot.buyer) !== JSON.stringify(buyer) ||
        doc.issueDate > issueDate,
    )
  )
    throw Error("Check order and parties");

  const kind = command.kind;
  const advance = history.find((doc) => doc.kind === "advance");
  const original = history.find((doc) => doc.kind === "supply");
  const payment =
    sale.paid && sale.settledAt && sale.settledBy && sale.settledCents
      ? {
          event: sale.settledBy.startsWith("fio:")
            ? "payment:" + sale.settledBy.slice(4)
            : "booking:" + sale.id + ":" + sale.settledAt,
          date: day(sale.settledAt),
          cents: amount.positive().parse(sale.settledCents),
        }
      : undefined;
  if (
    Boolean(sale.paid) !== Boolean(payment) ||
    (payment &&
      (payment.cents > sale.total ||
        payment.date > issueDate ||
        payment.date < day(sale.created))) ||
    (advance &&
      (advance.snapshot.receipt?.event !== payment?.event ||
        advance.grossCents !== payment?.cents))
  )
    throw Error("Check recorded payment");
  const items = positions(snapshot, locale);
  const data: Details = {
    version: 2,
    agreement: snapshot.terms,
    archiveThrough: String(Number(issueDate.slice(0, 4)) + 10) + "-12-31",
    locale,
    reference: sale.reference,
    seller,
    buyer,
    email: sale.email,
    vatRate: 23,
    lines: items,
    ...(kind !== "supply" && { orderLines: items }),
    structuredDelivery:
      mode ?? (buyer.type === "business" ? "review" : "outside"),
    payment: checkout.payment,
  };
  let event = "supply:" + sale.id;
  let supplyDate = issueDate;
  let grossCents = sale.total;
  let vatCents = vat(grossCents);
  let appliedCents = 0;
  let originalId: string | null = null;
  if (command.kind === "advance") {
    if (
      sale.cancelledAt ||
      !payment ||
      original ||
      advance ||
      checkout.payment !== "transfer"
    )
      throw Error("No prepayment");
    event = payment.event;
    supplyDate = payment.date;
    grossCents = appliedCents = payment.cents;
    vatCents = vat(grossCents);
    data.receipt = payment;
    data.lines = [
      {
        label: terms[locale].received,
        quantity: 1,
        grossCents,
        discountCents: 0,
      },
    ];
  } else if (command.kind === "supply") {
    supplyDate = command.supplyDate;
    if (
      sale.cancelledAt ||
      original ||
      supplyDate < day(sale.created) ||
      supplyDate > issueDate ||
      (advance && supplyDate < advance.supplyDate) ||
      (checkout.payment === "transfer" && payment && !advance)
    )
      throw Error("Check supply date or advance");
    if (payment) {
      data.receipt = payment;
      appliedCents = payment.cents;
    }
    if (advance)
      data.advance = {
        number: advance.number,
        cents: advance.grossCents,
        vatCents: advance.vatCents,
      };
  } else {
    if (
      !printable.test(command.reason) ||
      !original ||
      original.id !== command.originalId ||
      history.at(-1)?.id !== command.previousId
    )
      throw Error("Check original");
    if (JSON.stringify(original.snapshot.lines) !== JSON.stringify(items))
      throw Error("Check original items");
    const before =
      original.grossCents +
      history
        .filter((doc) => doc.kind === "correction")
        .reduce((sum, doc) => sum + doc.grossCents, 0);
    originalId = original.id;
    event = "correction:" + sale.id + ":" + command.previousId;
    supplyDate = original.supplyDate;
    grossCents = command.total - before;
    if (grossCents >= 0) throw Error("Expected a reduction");
    vatCents = vat(command.total) - vat(before);
    data.original = {
      number: original.number,
      grossCents: before,
      revisedCents: command.total,
      issueDate: original.issueDate,
      vatBefore: vat(before),
      vatAfter: vat(command.total),
      reason: command.reason,
    };
    data.version = 3;
    data.allocation = command.allocation;
    data.lines = distribute(
      remaining(snapshot, original, history),
      command.allocation,
      -grossCents,
    );
  }
  return {
    orderId: sale.id,
    kind,
    event,
    originalId,
    series: `PX-${codes[kind]}-${issueDate.slice(0, 4)}`,
    issuedAt: new Date(now).toISOString(),
    issueDate,
    supplyDate,
    grossCents,
    netCents: grossCents - vatCents,
    vatCents,
    appliedCents,
    balanceCents: grossCents - appliedCents,
    snapshot: data,
  };
}
