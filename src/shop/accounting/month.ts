import { DateTime } from "luxon";

export const zone = "Europe/Bratislava";
export function validPeriod(period: string, now = Date.now()) {
  return (
    /^20\d\d-(0[1-9]|1[0-2])$/.test(period) &&
    period <= DateTime.fromMillis(now, { zone }).toFormat("yyyy-MM")
  );
}

type Kind =
  "advance" | "supply" | "correction" | "transfer" | "collection" | "refund";
type Routing = {
  providerId: string | null;
  messageId: string | null;
  state: string;
  reporting: string | null;
  outcome: string | null;
  tddId: string | null;
  response: string | null;
};
type Entry = {
  routing?: Routing;
  kind: Kind;
  reference: string;
  date: string;
  order: string;
  cents: number;
  related: string | null;
  advance: number | null;
  net: number | null;
  vat: number | null;
  supply: string | null;
  orderId: string | null;
  id: string | null;
  payment: string | null;
};
type Exception = {
  reference: string;
  symbol: string | null;
  date: string;
  reason: string;
  currency: string;
  cents: number;
};
type Balance = { order: string; opening: number; closing: number };

const movements = `SELECT i.kind,i.number reference,i.issueDate date,json_extract(i.snapshot,'$.reference') "order",
 i.grossCents cents,coalesce(json_extract(i.snapshot,'$.original.number'),json_extract(i.snapshot,'$.advance.number')) related,
 coalesce(json_extract(i.snapshot,'$.advance.cents'),0) advance,
 i.netCents-coalesce(json_extract(i.snapshot,'$.advance.cents'),0)+coalesce(json_extract(i.snapshot,'$.advance.vatCents'),0) net,
 i.vatCents-coalesce(json_extract(i.snapshot,'$.advance.vatCents'),0) vat,i.supplyDate supply,i.orderId,i.id,json_extract(i.snapshot,'$.receipt.event') payment
 FROM invoice i WHERE i.issueDate < ?1 AND i.currency='EUR'
 UNION ALL
 SELECT CASE WHEN json_extract(o.snapshot,'$.checkout.payment')='collection' THEN 'collection' ELSE 'transfer' END,
 CASE WHEN o.settledBy LIKE 'fio:%' THEN 'payment:'||substr(o.settledBy,5) ELSE 'booking:'||o.id||':'||o.settledAt END,
 o.settledAt,o.reference,o.settledCents,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL
 FROM "order" o WHERE o.paid=1 AND o.settledAt < ?2 AND o.settledBy IS NOT NULL AND o.settledCents>0
 UNION ALL
 SELECT 'refund',m.id,m.booked,o.reference,r.cents,i.number,NULL,NULL,NULL,NULL,NULL,NULL,
 CASE WHEN r.paymentId IS NOT NULL THEN 'payment:'||r.paymentId ELSE 'booking:'||o.id||':'||o.settledAt END
 FROM refundDraft r JOIN bankMovement m ON m.id=r.settledId AND m.orderId=r.orderId
 JOIN "order" o ON o.id=r.orderId JOIN invoice i ON i.id=r.creditId AND i.orderId=r.orderId
 WHERE r.status='settled' AND m.reason='refund' AND m.booked < ?2 AND m.currency='EUR' AND m.cents=-r.cents`;

export function summarize(
  period: string,
  rows: Entry[],
  exceptions: Exception[],
) {
  const sequence = {
    transfer: 0,
    collection: 1,
    advance: 2,
    supply: 3,
    correction: 4,
    refund: 5,
  };
  const balances = new Map<string, Balance>(),
    active = new Set<string>();
  const totals = {
    opening: 0,
    advance: 0,
    supply: 0,
    correction: 0,
    transfer: 0,
    collection: 0,
    refund: 0,
    closing: 0,
  };
  const entries = [];
  for (const row of rows) {
    if (!Number.isSafeInteger(row.cents) || !row.order || !row.reference)
      throw Error("Invalid accounting entry");
    if (
      row.id &&
      (row.net === null ||
        row.vat === null ||
        row.net + row.vat + (row.advance ?? 0) !== row.cents)
    )
      throw Error("Invoice tax mismatch");
    const isPayment = row.kind === "transfer" || row.kind === "collection";
    const date =
      row.date.length === 10
        ? row.date
        : DateTime.fromISO(row.date, { zone }).toISODate();
    if (!date) throw Error("Invalid posting date");
    const when = date.slice(0, 7);
    if (when > period) continue;
    const change =
      row.kind === "advance" ? 0 : isPayment ? -row.cents : row.cents;
    const balance = balances.get(row.order) ?? {
      order: row.order,
      opening: 0,
      closing: 0,
    };
    if (when < period) {
      balance.opening += change;
      totals.opening += change;
    } else {
      totals[row.kind] += row.cents;
      entries.push({ ...row, date, change });
      active.add(row.order);
    }
    totals.closing += change;
    balance.closing += change;
    balances.set(row.order, balance);
  }
  if (
    !Number.isSafeInteger(totals.closing) ||
    totals.closing !==
      totals.opening +
        totals.supply +
        totals.correction -
        totals.transfer -
        totals.collection +
        totals.refund
  )
    throw Error("Unbalanced month");
  return {
    period,
    totals,
    entries: entries.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        sequence[a.kind] - sequence[b.kind] ||
        a.reference.localeCompare(b.reference),
    ),
    balances: [...balances.values()]
      .filter((b) => b.opening || active.has(b.order))
      .sort((a, b) => a.order.localeCompare(b.order)),
    exceptions: exceptions.map((e) => ({
      ...e,
      date: DateTime.fromISO(e.date, { zone }).toISODate()!,
    })),
  };
}

export type Report = ReturnType<typeof summarize>;
export async function monthly(
  db: D1Database,
  period: string,
  now = Date.now(),
) {
  if (!validPeriod(period, now)) throw Error("Invalid month");
  const from = DateTime.fromISO(period + "-01", { zone }),
    until = from.plus({ months: 1 });
  const [ledger, open, deliveries] = await db.batch([
    db.prepare(movements).bind(until.toISODate(), until.toUTC().toISO()),
    db
      .prepare(
        `SELECT id reference,reference symbol,booked date,reason,currency,cents FROM bankMovement
      WHERE reviewed IS NULL AND reason NOT IN ('matched','refund') AND booked>=? AND booked<? ORDER BY booked,id`,
      )
      .bind(from.toUTC().toISO(), until.toUTC().toISO()),
    db
      .prepare(
        `SELECT d.invoiceId,d.providerId,d.messageId,d.state,
      json_extract(d.report,'$.state') reporting,json_extract(d.report,'$.outcome') outcome,json_extract(d.report,'$.tddMessageId') tddId,json_extract(d.report,'$.c5ResponseCode') response
      FROM invoiceDelivery d JOIN invoice i ON i.id=d.invoiceId WHERE i.issueDate>=? AND i.issueDate<?`,
      )
      .bind(from.toISODate(), until.toISODate()),
  ]);
  const routing = new Map(
    (deliveries.results as (Routing & { invoiceId: string })[]).map(
      ({ invoiceId, ...row }) => [invoiceId, row],
    ),
  );
  for (const entry of ledger.results as Entry[]) {
    if (entry.id && routing.has(entry.id))
      entry.routing = routing.get(entry.id);
  }
  const report = summarize(
    period,
    ledger.results as Entry[],
    open.results as Exception[],
  );
  const raw = JSON.stringify(report);
  const bytes = new TextEncoder().encode(raw);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const revision = Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  return { report, revision, generated: new Date(now).toISOString() };
}

export type Edition = Awaited<ReturnType<typeof monthly>>;
export async function editions(db: D1Database, period: string) {
  if (!validPeriod(period)) throw Error("Invalid month");
  return (
    await db
      .prepare(
        "SELECT generated,revision FROM accountingReport WHERE period=? ORDER BY generated DESC, revision",
      )
      .bind(period)
      .all<{ generated: string; revision: string }>()
  ).results;
}

export async function saved(
  db: D1Database,
  period: string,
  revision: string,
): Promise<Edition | null> {
  const row = await db
    .prepare(
      "SELECT report,generated FROM accountingReport WHERE period=? AND revision=?",
    )
    .bind(period, revision)
    .first<{ report: string; generated: string }>();
  return (
    row && {
      report: JSON.parse(row.report),
      generated: row.generated,
      revision,
    }
  );
}

export async function capture(
  db: D1Database,
  actor: string,
  period: string,
  revision: string,
) {
  if (!actor || !validPeriod(period) || !/^[a-f0-9]{64}$/.test(revision))
    return null;
  const previous = await saved(db, period, revision);
  if (previous) return previous;
  const current = await monthly(db, period);
  if (current.revision !== revision) return null;
  await db
    .prepare(
      "INSERT INTO accountingReport(revision,period,generated,actor,report) VALUES (?,?,?,?,?) ON CONFLICT(revision) DO NOTHING",
    )
    .bind(
      revision,
      period,
      current.generated,
      actor,
      JSON.stringify(current.report),
    )
    .run();
  return saved(db, period, revision);
}

/** Keeps the finished month by itself on one of the first days of the next one,
 *  so there is always a version from before later corrections. */
export async function captureLastMonth(db: D1Database, now = Date.now()) {
  const today = DateTime.fromMillis(now, { zone });
  if (today.day > 10) return false;
  const period = today.minus({ months: 1 }).toFormat("yyyy-MM");
  if (
    await db
      .prepare("SELECT 1 FROM accountingReport WHERE period=? LIMIT 1")
      .bind(period)
      .first()
  )
    return false;
  const { report, revision } = await monthly(db, period, now);
  if (!report.entries.length) return false;
  return !!(await capture(db, "system", period, revision));
}

export type Sent = { revision: string; sentAt: number };
export const sentMonth = (db: D1Database, period: string) =>
  db
    .prepare("SELECT revision,sentAt FROM accountingSent WHERE period=?")
    .bind(period)
    .first<Sent>();

/** Notes which version the accountant has. Without a revision it is undone. */
export async function markSent(
  db: D1Database,
  actor: string,
  period: string,
  revision: string | null,
  now = Date.now(),
) {
  if (!validPeriod(period, now)) return false;
  if (!revision) {
    await db
      .prepare("DELETE FROM accountingSent WHERE period=?")
      .bind(period)
      .run();
    return true;
  }
  if (!(await capture(db, actor, period, revision))) return false;
  await db
    .prepare(
      `INSERT INTO accountingSent(period,revision,sentAt,sentBy) VALUES(?,?,?,?)
      ON CONFLICT(period) DO UPDATE SET revision=excluded.revision,sentAt=excluded.sentAt,sentBy=excluded.sentBy`,
    )
    .bind(period, revision, now, actor)
    .run();
  return true;
}

export async function savedMonths(db: D1Database) {
  return (
    await db
      .prepare(
        `SELECT r.period,max(r.generated) generated,s.sentAt FROM accountingReport r
        LEFT JOIN accountingSent s ON s.period=r.period GROUP BY r.period ORDER BY r.period DESC LIMIT 12`,
      )
      .all<{ period: string; generated: string; sentAt: number | null }>()
  ).results;
}
