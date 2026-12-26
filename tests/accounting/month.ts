import { z } from "zod";
import { reference, type Document } from "./document.ts";

const movement = z.object({
  kind: z.enum(["bank", "collection", "refund"]),
  order: reference.nullable(),
  transaction: reference,
  date: z.iso.date(),
  cents: z.int().positive(),
  currency: z.literal("EUR"),
});

function unique<T>(items: T[], key: (item: T) => string) {
  const map = new Map<string, T>();
  for (const item of items) {
    const id = key(item);
    if (map.has(id) && JSON.stringify(map.get(id)) !== JSON.stringify(item))
      throw Error("Conflicting entry " + id);
    map.set(id, item);
  }
  return [...map.values()];
}

export function month(
  period: string,
  generatedAt: string,
  documents: Document[],
  movements: unknown[],
) {
  z.iso.date().parse(period + "-01");
  z.iso.datetime().parse(generatedAt);
  if (new Set(documents.map((d) => d.seller.id)).size > 1)
    throw Error("Separate sellers");
  const docs = unique(documents, (d) => d.number ?? d.event);
  const cash = unique(
    movements.map((m) => movement.parse(m)),
    (m) => m.transaction,
  );
  const payments = new Map(cash.map((m) => [m.transaction, m]));
  const allocated = new Map<string, number>();
  for (const doc of docs) {
    if (doc.issueDate.slice(0, 7) > period) continue;
    for (const { transaction, cents } of doc.applied) {
      const payment = payments.get(transaction);
      const used = (allocated.get(transaction) ?? 0) + cents;
      if (
        !payment ||
        payment.kind === "refund" ||
        payment.order !== doc.order ||
        payment.date > doc.issueDate ||
        payment.cents < cents ||
        (doc.kind === "supply" && used > payment.cents)
      )
        throw Error("Unreconciled allocation " + transaction);
      if (doc.kind === "supply") allocated.set(transaction, used);
    }
  }
  const rows = [
    ...docs.map((d) => ({
      order: d.order,
      kind: d.kind,
      date: d.issueDate,
      eventDate: d.eventDate,
      reference: d.number ?? d.event,
      original: d.original,
      applied: d.applied.map((a) => a.transaction),
      net: d.netCents,
      vat: d.vatCents,
      cents: d.grossCents,
      change: d.kind === "supply" || d.kind === "correction" ? d.grossCents : 0,
    })),
    ...cash.map((m) => ({
      order: m.order,
      kind: m.kind,
      date: m.date,
      eventDate: m.date,
      reference: m.transaction,
      cents: m.cents,
      change: !m.order ? 0 : m.kind === "refund" ? m.cents : -m.cents,
    })),
  ].sort(
    (a, b) =>
      a.date.localeCompare(b.date, "en") ||
      a.kind.localeCompare(b.kind, "en") ||
      a.reference.localeCompare(b.reference, "en"),
  );
  const totals = {
    opening: 0,
    supply: 0,
    correction: 0,
    bank: 0,
    collection: 0,
    refund: 0,
    closing: 0,
  };
  const balances = new Map<
    string,
    {
      order: string;
      documents: string[];
      opening: number;
      change: number;
      closing: number;
    }
  >();
  const entries = [];
  const unmatched = [];
  for (const row of rows) {
    const month = row.date.slice(0, 7);
    if (month > period) break;
    if (!row.order) {
      if (month === period) unmatched.push(row);
      continue;
    }
    const balance = balances.get(row.order) ?? {
      order: row.order,
      documents: [] as string[],
      opening: 0,
      change: 0,
      closing: 0,
    };
    if (row.kind === "supply" || row.kind === "correction")
      balance.documents.push(row.reference);
    if (month < period) {
      balance.opening += row.change;
      totals.opening += row.change;
    } else {
      entries.push(row);
      balance.change += row.change;
      if (row.kind !== "proforma" && row.kind !== "advance")
        totals[row.kind] += row.cents;
    }
    balance.closing += row.change;
    balances.set(row.order, balance);
    totals.closing += row.change;
  }
  const expected =
    totals.opening +
    totals.supply +
    totals.correction -
    totals.bank -
    totals.collection +
    totals.refund;
  if (
    expected !== totals.closing ||
    !Object.values(totals).every(Number.isSafeInteger)
  )
    throw Error("Unreconciled period");
  const orders = [...balances.values()].filter(
    (b) => b.opening || b.closing || b.change,
  );
  const report = {
    period,
    currency: "EUR",
    unit: "cent",
    totals,
    orders,
    entries,
    unmatched,
  };
  return {
    generatedAt,
    report,
    content: JSON.stringify(report, null, 2) + "\n",
  };
}
