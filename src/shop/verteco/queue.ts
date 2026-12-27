import type { Issued } from "../invoices/model.ts";
import { day } from "../invoices/model.ts";
import {
  checksum,
  provider,
  ProviderError,
  type Packet,
  type Provider,
  type Sent,
  type Report,
} from "./client.ts";
import { documentType, sender, ubl } from "./ubl.ts";

type State =
  | "ready"
  | "sending"
  | "unknown"
  | "pending"
  | "failed"
  | "delivered";
type Row = Omit<Packet, "documentTypeId"> & {
  state: State;
  kind: Issued["kind"];
  providerId: string | null;
  issueDate: string;
  checkedAt: string | null;
  attemptedAt: string | null;
  sentAt: string | null;
  reason: string | null;
};
export type Delivery = {
  invoiceId: string;
  state: State;
  reason: string | null;
  providerId: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  report: Report | null;
};

export async function plan(
  db: D1Database,
  client: Provider,
  doc: Issued,
  account?: string,
) {
  const packet: Packet = {
    ...ubl(doc, account),
    invoiceId: doc.id,
    number: doc.number,
    issuedAt: doc.issuedAt,
    idempotencyKey: doc.id,
    checksum: "",
  };
  packet.checksum = checksum(packet.payload);
  await client.validate(packet);
  return db
    .prepare(
      `INSERT INTO invoiceDelivery(invoiceId,idempotencyKey,sender,receiver,payload,checksum,state)
   SELECT id,?,?,?,?,?,'ready' FROM invoice WHERE id=? AND number=?`,
    )
    .bind(
      packet.idempotencyKey,
      sender,
      packet.receiver,
      packet.payload,
      packet.checksum,
      doc.id,
      doc.number,
    );
}

export async function deliveries(db: D1Database, orderId: string) {
  const { results } = await db
    .prepare(
      `SELECT d.invoiceId,d.state,d.providerId,d.reason,d.sentAt,d.deliveredAt,d.report
  FROM invoiceDelivery d JOIN invoice i ON i.id=d.invoiceId WHERE i.orderId=?`,
    )
    .bind(orderId)
    .all<Omit<Delivery, "report"> & { report: string | null }>();
  return results.map((r) => ({
    ...r,
    report: r.report ? (JSON.parse(r.report) as Report) : null,
  }));
}

async function load(db: D1Database, orderId: string, invoiceId: string) {
  const row = await db
    .prepare(
      `SELECT d.*,i.number,i.issueDate,i.issuedAt,i.kind,
  json_extract(i.snapshot,'$.buyer.taxId') AS taxId
  FROM invoiceDelivery d JOIN invoice i ON i.id=d.invoiceId
  WHERE i.orderId=? AND d.invoiceId=? AND json_extract(i.snapshot,'$.structuredDelivery')='verteco'`,
    )
    .bind(orderId, invoiceId)
    .first<Row & { taxId: string }>();
  if (
    !row ||
    row.sender !== sender ||
    row.receiver !== "0245:" + row.taxId ||
    row.idempotencyKey !== row.invoiceId ||
    checksum(row.payload) !== row.checksum
  )
    throw new ProviderError("mismatch");
  return { ...row, documentTypeId: documentType(row.kind === "correction") };
}

async function record(db: D1Database, prior: Row, delivery: Sent, now: string) {
  const state: State =
    delivery.status === "delivered"
      ? "delivered"
      : ["failed", "rejected", "undeliverable"].includes(delivery.status)
        ? "failed"
        : "pending";
  const report =
    delivery.fsReport ??
    (delivery.fsReportedAt
      ? { state: "reported", reportedAt: delivery.fsReportedAt }
      : null);
  await db
    .prepare(
      `UPDATE invoiceDelivery SET state=?,providerId=?,messageId=coalesce(?,messageId),
 sentAt=coalesce(?,sentAt),deliveredAt=coalesce(?,deliveredAt),report=coalesce(?,report),checkedAt=?,reason=?
 WHERE invoiceId=? AND state=? AND attemptedAt IS ? AND checkedAt IS ?`,
    )
    .bind(
      state,
      delivery.documentId,
      delivery.peppolMessageId ?? null,
      delivery.sentAt ?? null,
      delivery.deliveredAt ?? null,
      report ? JSON.stringify(report) : null,
      now,
      state === "failed" ? delivery.status : null,
      prior.invoiceId,
      prior.state,
      prior.attemptedAt,
      prior.checkedAt,
    )
    .run();
}

export async function checkDelivery(
  db: D1Database,
  client: Provider,
  orderId: string,
  invoiceId: string,
  time = Date.now(),
) {
  const row = await load(db, orderId, invoiceId);
  if (
    row.state === "ready" ||
    (row.state === "failed" &&
      (!row.providerId || (row.reason === "rejected" && !row.sentAt))) ||
    (row.state === "sending" &&
      (!row.attemptedAt || time - Date.parse(row.attemptedAt) < 60000))
  )
    return;
  const now = new Date(time).toISOString();
  const sent = await client.lookup(row, row.providerId);
  if (sent) return record(db, row, sent, now);
  if (row.state !== "unknown" && row.state !== "sending")
    throw new ProviderError("mismatch");
  await db
    .prepare(
      `UPDATE invoiceDelivery SET state='unknown',reason='absent',checkedAt=?
 WHERE invoiceId=? AND state=? AND attemptedAt IS ? AND checkedAt IS ?`,
    )
    .bind(now, row.invoiceId, row.state, row.attemptedAt, row.checkedAt)
    .run();
}

export async function dispatch(
  db: D1Database,
  client: Provider,
  orderId: string,
  invoiceId: string,
  clock = Date.now,
) {
  const row = await load(db, orderId, invoiceId);
  if (row.state === "unknown" && row.reason === "absent") {
    const found = await client.lookup(row, null);
    if (found) return record(db, row, found, new Date(clock()).toISOString());
    await client.validate(row);
  } else if (row.state !== "ready") return;
  const now = new Date(clock()).toISOString();
  if (day(now) !== row.issueDate) throw new ProviderError("mismatch");
  const claim = await db
    .prepare(
      `UPDATE invoiceDelivery SET state='sending',reason=NULL,attemptedAt=?,checkedAt=NULL
 WHERE invoiceId=? AND state=? AND attemptedAt IS ? AND checkedAt IS ? AND providerId IS NULL`,
    )
    .bind(now, invoiceId, row.state, row.attemptedAt, row.checkedAt)
    .run();
  if (!claim.meta.changes) return;
  try {
    const sent = await client.send(row);
    const rejected = sent.status === "REJECTED" || sent.undeliverable;
    await db
      .prepare(
        `UPDATE invoiceDelivery SET state=?,providerId=?,messageId=?,reason=?
    WHERE invoiceId=? AND state='sending' AND attemptedAt=?`,
      )
      .bind(
        rejected ? "failed" : "pending",
        sent.providerDocumentId ?? null,
        sent.peppolMessageId ?? null,
        rejected
          ? sent.status === "REJECTED"
            ? "rejected"
            : "undeliverable"
          : null,
        invoiceId,
        now,
      )
      .run();
  } catch {
    await db
      .prepare(
        `UPDATE invoiceDelivery SET state='unknown' WHERE invoiceId=? AND state='sending' AND attemptedAt=?`,
      )
      .bind(invoiceId, now)
      .run();
  }
}

export async function reconcileDeliveries(
  env: { DB: D1Database },
  fetcher?: typeof fetch,
) {
  const client = provider(env, fetcher);
  if (!client) return;
  const { results } = await env.DB.prepare(
    `SELECT d.invoiceId,i.orderId,d.checkedAt FROM invoiceDelivery d JOIN invoice i ON i.id=d.invoiceId
  WHERE d.state IN ('pending','sending','unknown') OR (
    (d.state='delivered' OR (d.state='failed' AND d.providerId IS NOT NULL AND (d.reason IS NOT 'rejected' OR d.sentAt IS NOT NULL)))
    AND json_extract(d.report,'$.state') IS NOT 'not_required'
    AND coalesce(json_extract(d.report,'$.outcome'),json_extract(d.report,'$.c5ResponseCode')) IS NULL
  )
  ORDER BY d.checkedAt LIMIT 8`,
  ).all<{ invoiceId: string; orderId: string; checkedAt: string | null }>();
  for (const row of results) {
    try {
      await checkDelivery(env.DB, client, row.orderId, row.invoiceId);
    } catch {
      await env.DB.prepare(
        "UPDATE invoiceDelivery SET checkedAt=? WHERE invoiceId=? AND checkedAt IS ?",
      )
        .bind(new Date().toISOString(), row.invoiceId, row.checkedAt)
        .run();
      console.warn("Verteco status unavailable");
    }
  }
}
