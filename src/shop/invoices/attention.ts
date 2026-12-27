import type { Instruction, Sale } from "./model.ts";

type Failure = "ledger" | "provider" | "validation";

export async function noteFailure(
  db: D1Database,
  order: Sale,
  command: Instruction,
  prior: number,
  reason: Failure,
  now: number,
) {
  await db
    .prepare(
      `INSERT INTO invoiceFailure(orderId,kind,previousId,reason,attemptedAt)
    SELECT o.id,?,?,?,? FROM "order" o
    WHERE o.id=? AND o.revision=? AND o.cancelledAt IS ? AND o.settledAt IS ?
      AND o.snapshot=? AND (SELECT count(*) FROM invoice i WHERE i.orderId=o.id)=?
    ON CONFLICT(orderId,kind) DO UPDATE SET
      previousId=excluded.previousId,reason=excluded.reason,
      attemptedAt=CASE WHEN previousId IS excluded.previousId THEN attemptedAt ELSE excluded.attemptedAt END`,
    )
    .bind(
      command.kind,
      command.kind === "correction" ? command.previousId : null,
      reason,
      new Date(now).toISOString(),
      order.id,
      order.revision,
      order.cancelledAt,
      order.settledAt,
      order.snapshot,
      prior,
    )
    .run();
}

export async function issueFailures(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT f.orderId,o.reference,f.kind,f.attemptedAt,f.reason,i.number
    FROM invoiceFailure f JOIN "order" o ON o.id=f.orderId
    LEFT JOIN invoice i ON i.id=f.previousId AND i.orderId=f.orderId
    WHERE o.reference IS NOT NULL AND o.snapshot IS NOT NULL AND (
      (f.kind='correction' AND i.id=(SELECT id FROM invoice WHERE orderId=f.orderId ORDER BY rowid DESC LIMIT 1))
      OR (f.kind<>'correction' AND o.cancelledAt IS NULL AND (f.kind<>'advance' OR o.paid=1)
        AND NOT EXISTS (SELECT 1 FROM invoice WHERE orderId=f.orderId AND kind IN (f.kind,'supply')))
    )`,
    )
    .all<{
      orderId: string;
      reference: string;
      kind: Instruction["kind"];
      attemptedAt: string;
      reason: Failure;
      number: string | null;
    }>();
  return results;
}

type Incident = {
  orderId: string;
  reference: string;
  id: string;
  number: string;
  since: string;
  reason: "verteco" | "taxReport";
  status:
    | "failed"
    | "unknown"
    | "ready"
    | "pending"
    | "rejected"
    | "reserved"
    | "delayed";
};

export async function deliveryFailures(
  db: D1Database,
  now: number,
  cutoff: number,
) {
  const { results } = await db
    .prepare(
      `SELECT i.orderId,o.reference,i.id,i.number,i.issuedAt,d.state,d.reason,d.sentAt,d.attemptedAt,
      json_extract(d.report,'$.state') AS report,
      json_extract(d.report,'$.reportedAt') AS reportedAt,
      json_extract(d.report,'$.c5ResponseAt') AS respondedAt,
      coalesce(json_extract(d.report,'$.outcome'),json_extract(d.report,'$.c5ResponseCode')) AS outcome
    FROM invoiceDelivery d INDEXED BY invoice_delivery_attention
    JOIN invoice i ON i.id=d.invoiceId JOIN "order" o ON o.id=i.orderId
    WHERE (d.state<>'delivered' OR (json_extract(d.report,'$.state') IS NOT 'not_required'
      AND coalesce(json_extract(d.report,'$.outcome'),json_extract(d.report,'$.c5ResponseCode'),'') NOT IN ('accepted','AP')))
      AND o.reference IS NOT NULL`,
    )
    .all<{
      orderId: string;
      reference: string;
      id: string;
      number: string;
      issuedAt: string;
      state: string;
      reason: string | null;
      sentAt: string | null;
      attemptedAt: string | null;
      report: string | null;
      reportedAt: string | null;
      respondedAt: string | null;
      outcome: string | null;
    }>();
  const entries: Incident[] = [];
  for (const row of results) {
    const { orderId, reference, id, number, state, outcome } = row;
    const doc = { orderId, reference, id, number };
    const since = row.attemptedAt ?? row.issuedAt;
    if (state === "failed" || state === "unknown" || state === "ready")
      entries.push({ ...doc, since, reason: "verteco", status: state });
    else if (state === "sending" && Date.parse(since) <= now - 60000)
      entries.push({ ...doc, since, reason: "verteco", status: "unknown" });
    else if (state === "pending" && Date.parse(since) <= cutoff)
      entries.push({ ...doc, since, reason: "verteco", status: "pending" });

    const reported = row.reportedAt ?? row.sentAt ?? since;
    if (
      outcome === "rejected" ||
      outcome === "RE" ||
      outcome === "accepted_with_reservations" ||
      outcome === "AB"
    )
      entries.push({
        ...doc,
        since: row.respondedAt ?? reported,
        reason: "taxReport",
        status:
          outcome === "rejected" || outcome === "RE" ? "rejected" : "reserved",
      });
    else if (
      !outcome &&
      row.report !== "not_required" &&
      (row.report ||
        row.sentAt ||
        state === "delivered" ||
        row.reason === "undeliverable") &&
      Date.parse(reported) <= cutoff
    )
      entries.push({
        ...doc,
        since: reported,
        reason: "taxReport",
        status: "delayed",
      });
  }
  return entries;
}
