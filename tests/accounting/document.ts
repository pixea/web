import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

export const reference = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_./-]{0,79}$/);
export const timestamp = z.iso
  .datetime()
  .refine(
    (value) => !/\.\d{4,}Z$/.test(value),
    "Expected UTC with millisecond precision or less",
  )
  .transform((value) => new Date(value).toISOString());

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
  recordedAt: timestamp,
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
    z.object({
      transaction: reference,
      cents: cents.positive(),
      advance: reference.optional(),
    }),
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

export function checkedDocument(doc: Document): Document {
  const { number, ...data } = doc;
  const record = calculate(data);
  if (!isDeepStrictEqual(record, data))
    throw Error("Inconsistent document totals or fields");
  if (
    record.kind === "proforma"
      ? number !== null
      : !number || !/^TEST[A-Z0-9-]*-\d{6,}$/.test(number)
  )
    throw Error("Invalid synthetic document number");
  return { ...record, number };
}

type RecordData = ReturnType<typeof calculate>;

function references(record: RecordData) {
  return [
    ...(record.original ? [record.original] : []),
    ...record.applied.flatMap((a) => (a.advance ? [a.advance] : [])),
  ];
}

export function checkReferences(
  record: RecordData,
  lookup: (number: string) => RecordData | undefined,
) {
  for (const number of references(record)) {
    const linked = lookup(number);
    if (
      !linked ||
      linked.seller.id !== record.seller.id ||
      linked.buyer.id !== record.buyer.id ||
      linked.buyer.type !== record.buyer.type ||
      linked.order !== record.order ||
      linked.issueDate > record.issueDate ||
      linked.recordedAt > record.recordedAt ||
      linked.event === record.event
    )
      throw Error("Unknown original document " + number);
  }
  for (const a of record.applied) {
    if (!a.advance) continue;
    const advance = lookup(a.advance);
    if (
      record.kind !== "supply" ||
      advance?.kind !== "advance" ||
      !advance.applied.some(
        (p) => p.transaction === a.transaction && p.cents >= a.cents,
      )
    )
      throw Error("Invalid advance reference");
  }
}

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
  const linked = new Map<string, RecordData>();
  for (const number of references(record)) {
    const data = await db
      .prepare(
        "SELECT data FROM testDocument WHERE seller=? AND series || '-' || printf('%06d',serial)=?",
      )
      .bind(seller.id, number)
      .first<string>("data");
    if (data) linked.set(number, JSON.parse(data));
  }
  checkReferences(record, (number) => linked.get(number));
  const data = JSON.stringify(record);
  await db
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
  if (!saved || saved.series !== series || saved.data !== data)
    throw Error("Conflicting document event");
  return {
    ...JSON.parse(saved.data),
    number: saved.series + "-" + String(saved.serial).padStart(6, "0"),
  };
}
