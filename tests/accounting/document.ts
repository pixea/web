import { z } from "zod";

export const reference = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_./-]{0,79}$/);
const party = z.object({
  name: z.string().trim().min(1),
  address: z.string().trim().min(1),
  id: reference.startsWith("TEST-"),
});
const cents = z.int().min(-2147483647).max(2147483647);
const draft = z.object({
  event: reference,
  order: reference,
  kind: z.enum(["proforma", "advance", "supply", "correction"]),
  original: reference.optional(),
  issueDate: z.iso.date(),
  eventDate: z.iso.date(),
  currency: z.literal("EUR"),
  seller: party,
  buyer: party.extend({ type: z.enum(["private", "business", "public"]) }),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(1),
        quantity: z.int().min(1),
        unitCents: cents,
        discountCents: cents.nonnegative(),
        vatCents: cents,
        treatment: reference,
      }),
    )
    .min(1),
  applied: z.array(
    z.object({ transaction: reference, cents: cents.positive() }),
  ),
});

export function calculate(input: unknown) {
  const d = draft.parse(input);
  if ((d.kind === "correction") !== !!d.original)
    throw Error("Correction needs its original");
  const lines = d.lines.map((line) => {
    const netCents = cents.parse(
      line.quantity * line.unitCents - line.discountCents,
    );
    if (
      (d.kind !== "correction" && netCents < 0) ||
      line.vatCents * netCents < 0
    )
      throw Error("Invalid line sign");
    return { ...line, netCents };
  });
  const netCents = cents.parse(lines.reduce((sum, l) => sum + l.netCents, 0));
  const vatCents = cents.parse(lines.reduce((sum, l) => sum + l.vatCents, 0));
  const grossCents = cents.parse(netCents + vatCents);
  const appliedCents = cents.parse(
    d.applied.reduce((sum, a) => sum + a.cents, 0),
  );
  if (
    new Set(d.applied.map((a) => a.transaction)).size !== d.applied.length ||
    appliedCents > Math.max(0, grossCents)
  )
    throw Error("Invalid payment allocation");
  return {
    ...d,
    lines,
    netCents,
    vatCents,
    grossCents,
    appliedCents,
    balanceCents: grossCents - appliedCents,
    deliveryReview:
      d.kind === "proforma" || d.buyer.type === "private"
        ? "outside"
        : "pending",
  };
}

export type Document = ReturnType<typeof calculate> & { number: string | null };

export async function saveFixture(
  db: D1Database,
  input: unknown,
  series = "TEST",
): Promise<Document> {
  const record = calculate(input);
  if (record.kind === "proforma") return { ...record, number: null };
  if (!/^TEST[A-Z0-9-]*$/.test(series))
    throw Error("Synthetic series required");
  const { seller, event } = record;
  if (record.original) {
    const original = await db
      .prepare(
        `
      SELECT 1 FROM testDocument WHERE seller=? AND series || '-' || printf('%06d',serial)=?
      AND json_extract(data,'$.order')=? AND json_extract(data,'$.buyer.id')=?
    `,
      )
      .bind(seller.id, record.original, record.order, record.buyer.id)
      .first();
    if (!original) throw Error("Unknown original document");
  }
  const data = JSON.stringify(record);
  const result = await db
    .prepare(
      `
    INSERT INTO testDocument(seller,series,serial,event,data)
    SELECT ?,?,coalesce(max(serial),0)+1,?,?
    FROM testDocument WHERE seller=? AND series=?
    ON CONFLICT(seller,event) DO NOTHING
  `,
    )
    .bind(seller.id, series, event, data, seller.id, series)
    .run();
  const saved = await db
    .prepare(
      "SELECT series,serial,data FROM testDocument WHERE seller=? AND event=?",
    )
    .bind(seller.id, event)
    .first<{ series: string; serial: number; data: string }>();
  if (!saved || (!result.meta.changes && saved.data !== data))
    throw Error("Conflicting document event");
  return {
    ...JSON.parse(saved.data),
    number: saved.series + "-" + String(saved.serial).padStart(6, "0"),
  };
}
