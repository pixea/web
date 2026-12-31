import { loadShop } from "../../lib/shop-details.ts";
import { ProviderError, type Provider } from "../verteco/client.ts";
import { dispatch, plan } from "../verteco/queue.ts";
import { noteFailure } from "./attention.ts";
import type { Snapshot } from "../model";
import {
  day,
  instruction,
  prepare,
  type Instruction,
  type Issued,
  type Sale,
} from "./model.ts";

export function enabled(env: {
  [key: string]: unknown;
  PIXEA_INVOICES?: string;
  PIXEA_ENVIRONMENT?: string;
}) {
  return env.PIXEA_ENVIRONMENT === "production" && env.PIXEA_INVOICES === "1";
}

type Row = Omit<Issued, "snapshot"> & { snapshot: string };
function decode(row: Row): Issued {
  return { ...row, snapshot: JSON.parse(row.snapshot) };
}

export async function documents(db: D1Database, orderId: string) {
  const { results } = await db
    .prepare("SELECT * FROM invoice WHERE orderId=? ORDER BY rowid")
    .bind(orderId)
    .all<Row>();
  return results.map(decode);
}

export async function documentById(
  db: D1Database,
  orderId: string,
  id: string,
) {
  const row = await db
    .prepare("SELECT * FROM invoice WHERE orderId=? AND id=?")
    .bind(orderId, id)
    .first<Row>();
  return row && decode(row);
}

function notify(
  db: D1Database,
  orderId: string,
  id: string,
  key: string,
  issued: boolean,
) {
  return db
    .prepare(
      `INSERT INTO outbox(id,orderId,staff,status,revision,created,subject,locale)
  SELECT ?,i.orderId,0,o.status,o.revision,strftime('%Y-%m-%dT%H:%M:%fZ','now'),
    CASE json_extract(i.snapshot,'$.locale')
    WHEN 'sk' THEN CASE i.kind WHEN 'advance' THEN 'Faktúra k prijatej platbe' WHEN 'supply' THEN 'Faktúra' ELSE 'Opravná faktúra' END
    ELSE CASE i.kind WHEN 'advance' THEN 'Advance payment invoice' WHEN 'supply' THEN 'Invoice' ELSE 'Corrective invoice' END END ||' '||i.number,
    json_extract(i.snapshot,'$.locale')
  FROM invoice i JOIN "order" o ON o.id=i.orderId
  WHERE i.id=? AND i.orderId=? AND o.email=json_extract(o.snapshot,'$.checkout.email') AND o.email=json_extract(i.snapshot,'$.email')
    AND (?=0 OR changes()=1) ON CONFLICT(id) DO NOTHING`,
    )
    .bind("invoice-" + key, id, orderId, Number(issued));
}

export async function resendInvoice(
  db: D1Database,
  orderId: string,
  id: string,
  nonce: string,
) {
  const result = await notify(db, orderId, id, id + "-" + nonce, false).run();
  return result.meta.changes === 1;
}

export async function issue(
  db: D1Database,
  orderId: string,
  request: Instruction,
  actor: string,
  now = Date.now(),
  expectedRevision?: number,
  structured?: Provider,
  clock = Date.now,
) {
  const command = instruction.parse(request);
  if (!actor) throw Error("Missing issuer");
  const order = await db
    .prepare(
      `SELECT id,reference,created,email,snapshot,total,paid,settledAt,settledBy,settledCents,status,revision,cancelledAt
    FROM "order" WHERE id=? AND snapshot IS NOT NULL AND reference IS NOT NULL`,
    )
    .bind(orderId)
    .first<Sale>();
  if (
    !order ||
    (expectedRevision !== undefined && expectedRevision !== order.revision)
  )
    throw Error("Order unavailable");
  const history = await documents(db, orderId);
  const retry = history.findIndex((doc) =>
    command.kind === "correction"
      ? doc.event === "correction:" + orderId + ":" + command.previousId
      : doc.kind === command.kind,
  );
  const item = prepare(
    order,
    command,
    retry < 0 ? history : history.slice(0, retry),
    now,
    (await loadShop(db)).seller,
    structured ? "verteco" : undefined,
  );
  if (retry >= 0) {
    const original = history[retry];
    if (
      (command.kind === "correction" && retry !== history.length - 1) ||
      JSON.stringify(item.snapshot.allocation) !==
        JSON.stringify(original.snapshot.allocation) ||
      item.event !== original.event ||
      item.originalId !== original.originalId ||
      item.grossCents !== original.grossCents ||
      item.supplyDate !== original.supplyDate ||
      item.snapshot.original?.reason !== original.snapshot.original?.reason ||
      JSON.stringify(item.snapshot.buyer) !==
        JSON.stringify(original.snapshot.buyer)
    )
      throw Error("Conflicting retry");
    return original;
  }
  const id = crypto.randomUUID();
  const seller = item.snapshot.seller.companyId;
  const failed = (reason: "provider" | "validation" | "ledger") =>
    noteFailure(db, order, command, history.length, reason, now).catch(() =>
      console.warn("Invoice failure could not be recorded"),
    );
  let next: number | null = null;
  let delivery: D1PreparedStatement | undefined;
  if (structured) {
    next = await db
      .prepare(
        "SELECT coalesce(max(sequence),0)+1 n FROM invoice WHERE sellerId=? AND series=?",
      )
      .bind(seller, item.series)
      .first<number>("n");
    if (!next) throw Error("Series unavailable");
    const number = item.series + "-" + String(next).padStart(6, "0");
    const snapshot: Snapshot = JSON.parse(order.snapshot);
    try {
      delivery = await plan(
        db,
        structured,
        { ...item, id, number },
        snapshot.bank?.iban,
      );
    } catch (error) {
      if (error instanceof ProviderError) {
        if (error.code === "unavailable") await failed("provider");
        if (error.code === "invalid") await failed("validation");
      }
      throw error;
    }
    if (day(clock()) !== item.issueDate) throw Error("Issue date changed");
  }
  const insert = db
    .prepare(
      `WITH next(n) AS (
      SELECT coalesce(max(sequence),0)+1 FROM invoice WHERE sellerId=? AND series=?
    )
    INSERT INTO invoice(id,orderId,kind,originalId,sellerId,series,sequence,number,event,issuedAt,issuedBy,issueDate,supplyDate,
      netCents,vatCents,grossCents,appliedCents,balanceCents,snapshot)
    SELECT ?,o.id,?,?,?,?,n,?||'-'||printf('%06d',n),?,?,?,?,?,?,?,?,?,?,? FROM next,"order" o
    WHERE o.id=? AND o.email=? AND o.reference=? AND o.revision=? AND o.snapshot=? AND o.total=? AND o.paid=? AND o.settledAt IS ?
      AND o.settledCents IS ? AND o.settledBy IS ? AND o.cancelledAt IS ?
      AND (SELECT count(*) FROM invoice i WHERE i.orderId=o.id)=? AND n=coalesce(?,n)
      AND (?=0 OR NOT EXISTS (SELECT 1 FROM outbox q WHERE q.orderId=o.id AND q.staff=0 AND q.sent IS NULL
      AND q.id NOT LIKE 'invoice-%' AND (q.revision=0 OR q.status='delivery')))
    ON CONFLICT(event) DO NOTHING`,
    )
    .bind(
      seller,
      item.series,
      id,
      item.kind,
      item.originalId,
      seller,
      item.series,
      item.series,
      item.event,
      item.issuedAt,
      actor,
      item.issueDate,
      item.supplyDate,
      item.netCents,
      item.vatCents,
      item.grossCents,
      item.appliedCents,
      item.balanceCents,
      JSON.stringify(item.snapshot),
      order.id,
      order.email,
      order.reference,
      order.revision,
      order.snapshot,
      order.total,
      order.paid,
      order.settledAt,
      order.settledCents,
      order.settledBy,
      order.cancelledAt,
      history.length,
      next,
      Number(command.kind === "correction" && !order.paid),
    );
  const batch = [insert, notify(db, orderId, id, id, true)];
  if (delivery) batch.push(delivery);
  try {
    await db.batch(batch);
  } catch (error) {
    await failed("ledger");
    throw error;
  }
  const saved = await db
    .prepare("SELECT * FROM invoice WHERE orderId=? AND event=?")
    .bind(orderId, item.event)
    .first<Row>();
  if (
    !saved ||
    saved.supplyDate !== item.supplyDate ||
    saved.snapshot !== JSON.stringify(item.snapshot)
  )
    throw Error("Order or document changed");
  if (saved.id === id) {
    await db
      .prepare(
        "DELETE FROM invoiceFailure WHERE orderId=? AND kind=? AND previousId IS ?",
      )
      .bind(
        orderId,
        command.kind,
        command.kind === "correction" ? command.previousId : null,
      )
      .run()
      .catch(() => console.warn("Invoice failure cleanup pending"));
  }
  if (structured && saved.id === id) {
    await dispatch(db, structured, orderId, id, clock).catch(() =>
      console.warn("Structured invoice pending"),
    );
  }
  return decode(saved);
}

export async function reconcileAdvances(
  db: D1Database,
  { orderId, now = Date.now() }: { orderId?: string; now?: number } = {},
) {
  const { results } = await db
    .prepare(
      `SELECT o.id, o.settledBy FROM "order" o
    WHERE (? IS NULL OR o.id=?) AND o.paid=1 AND o.cancelledAt IS NULL AND o.settledCents>0
    AND json_extract(o.snapshot,'$.invoicePolicy')='PX-SK-1'
    AND json_extract(o.snapshot,'$.terms.invoiceDelivery')='pdf-and-paper-v1'
    AND json_extract(o.snapshot,'$.checkout.payment')='transfer'
    AND json_extract(o.snapshot,'$.checkout.billing.country')='SK'
    AND (?<'2027-01-01' OR json_extract(o.snapshot,'$.checkout.billing.type')='private')
    AND NOT EXISTS(SELECT 1 FROM invoice WHERE orderId=o.id)
    ORDER BY random() LIMIT 15`,
    )
    .bind(orderId ?? null, orderId ?? null, day(now))
    .all<{ id: string; settledBy: string }>();
  let issued = 0;
  let failed = 0;
  for (const order of results) {
    try {
      await issue(db, order.id, { kind: "advance" }, order.settledBy, now);
      issued++;
    } catch {
      failed++;
    }
  }
  return { issued, failed };
}

export async function credited(db: D1Database, orderId: string) {
  const correction = await db
    .prepare("SELECT 1 FROM invoice WHERE orderId=? AND kind='correction'")
    .bind(orderId)
    .first();
  return Boolean(correction);
}
