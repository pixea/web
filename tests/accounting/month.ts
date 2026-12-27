import { z } from "zod";
import {
  checkedDocument,
  checkReferences,
  reference,
  timestamp,
  type Document,
} from "./document.ts";

const movement = z.object({
  kind: z.enum(["bank", "collection", "refund"]),
  order: reference.nullable(),
  transaction: reference,
  document: reference.optional(),
  reverses: reference.optional(),
  recordedAt: timestamp,
  date: z.iso.date(),
  cents: z.int().positive(),
  currency: z.literal("EUR"),
});

const posting = movement.pick({ date: true, recordedAt: true });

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

function reconcile(docs: Document[], cash: z.infer<typeof movement>[]) {
  const invoices = new Map(docs.map((d) => [d.number, d]));
  const payments = new Map(cash.map((m) => [m.transaction, m]));
  const allocated = new Map<string, number>();
  function apply(key: string, cents: number, limit: number) {
    const used = (allocated.get(key) ?? 0) + cents;
    if (used > limit) throw Error("Excess allocation " + key);
    allocated.set(key, used);
  }
  for (const doc of docs) {
    checkReferences(doc, (number) => invoices.get(number));
    for (const { transaction, cents, advance } of doc.applied) {
      const payment = payments.get(transaction);
      if (
        !payment ||
        payment.kind === "refund" ||
        payment.order !== doc.order ||
        payment.date > doc.issueDate
      )
        throw Error("Unreconciled allocation " + transaction);
      // The advance acknowledges the same receipt that reduces the final invoice.
      const stage = doc.kind === "advance" ? "advance:" : "settlement:";
      apply(stage + transaction, cents, payment.cents);
      if (advance) {
        const source = invoices
          .get(advance)
          ?.applied.find((a) => a.transaction === transaction);
        apply(
          "advance-applied:" + advance + ":" + transaction,
          cents,
          source?.cents ?? 0,
        );
      }
    }
  }
  for (const m of cash) {
    if (!m.order) {
      if (m.document || m.reverses) throw Error("Unmatched entry with links");
      continue;
    }
    const doc = m.document ? invoices.get(m.document) : undefined;
    if (m.document && (!doc || doc.order !== m.order || doc.issueDate > m.date))
      throw Error("Invalid payment document");
    if (m.kind !== "refund") {
      if (m.reverses) throw Error("Only refunds reverse receipts");
      if (doc) {
        if (doc.kind !== "supply" && doc.kind !== "correction")
          throw Error("Invalid settlement document");
        apply("settlement:" + m.transaction, m.cents, m.cents);
        apply("due:" + doc.number, m.cents, doc.balanceCents);
      }
      continue;
    }
    const receipt = m.reverses ? payments.get(m.reverses) : undefined;
    if (
      !receipt ||
      receipt.kind === "refund" ||
      receipt.order !== m.order ||
      receipt.date > m.date ||
      doc?.kind !== "correction" ||
      doc.grossCents >= 0 ||
      !doc.original
    )
      throw Error("Invalid refund link");
    const allocatedToOriginal =
      receipt.document === doc.original
        ? receipt.cents
        : invoices
            .get(doc.original)
            ?.applied.find((a) => a.transaction === receipt.transaction)?.cents;
    if (!allocatedToOriginal) throw Error("Invalid refund allocation");
    apply("refund:" + receipt.transaction, m.cents, receipt.cents);
    apply(
      "reversal:" + doc.original + ":" + receipt.transaction,
      m.cents,
      allocatedToOriginal,
    );
    apply("credit:" + doc.number, m.cents, -doc.grossCents);
  }
}

export function month(
  period: string,
  generatedAt: string,
  documents: Document[],
  movements: unknown[],
  asOf = generatedAt,
) {
  z.iso.date().parse(period + "-01");
  const cutoff = timestamp.parse(asOf);
  if (cutoff > timestamp.parse(generatedAt))
    throw Error("Cutoff after generation");
  const visible = documents
    .filter(
      (d) =>
        d.issueDate.slice(0, 7) <= period &&
        timestamp.parse(d.recordedAt) <= cutoff,
    )
    .map(checkedDocument);
  if (new Set(visible.map((d) => d.seller.id)).size > 1)
    throw Error("Separate sellers");
  const docs = unique(
    unique(visible, (d) => d.event),
    (d) => d.number ?? "request:" + d.event,
  );
  const cash = unique(
    movements
      .filter((entry) => {
        const { date, recordedAt } = posting.parse(entry);
        return date.slice(0, 7) <= period && recordedAt <= cutoff;
      })
      .map((m) => movement.parse(m)),
    (m) => m.transaction,
  );
  reconcile(docs, cash);
  const rows = [
    ...docs.map((d) => ({
      order: d.order,
      kind: d.kind,
      date: d.issueDate,
      eventDate: d.eventDate,
      recordedAt: d.recordedAt,
      reference: d.number ?? d.event,
      original: d.original,
      applied: d.applied,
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
      recordedAt: m.recordedAt,
      reference: m.transaction,
      document: m.document,
      reverses: m.reverses,
      cents: m.cents,
      change: !m.order ? 0 : m.kind === "refund" ? m.cents : -m.cents,
    })),
  ].sort(
    (a, b) =>
      a.date.localeCompare(b.date, "en") ||
      a.recordedAt.localeCompare(b.recordedAt, "en") ||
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
  const active = new Set<string>();
  const entries = [];
  const unmatched = [];
  for (const row of rows) {
    const month = row.date.slice(0, 7);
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
    if (
      row.kind === "supply" ||
      row.kind === "correction" ||
      row.kind === "advance"
    )
      balance.documents.push(row.reference);
    if (month < period) {
      balance.opening += row.change;
      totals.opening += row.change;
    } else {
      active.add(row.order);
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
    (b) => b.opening || b.closing || active.has(b.order),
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
    asOf: cutoff,
    report,
    content: JSON.stringify(report, null, 2) + "\n",
  };
}
