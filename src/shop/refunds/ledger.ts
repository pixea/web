import { z } from "zod";
import { fioCredentials, reserveFio } from "../fio.ts";
import { file, recipient, upload } from "./bank.ts";

type Bank = NonNullable<ReturnType<typeof fioCredentials>>;
type Status =
  | "draft"
  | "submitting"
  | "review"
  | "pending"
  | "settled"
  | "rejected";
export type Refund = {
  creditId: string;
  number: string;
  cents: number;
  id: string | null;
  beneficiary: string | null;
  iban: string | null;
  status: Status | null;
  instruction: string | null;
};

const available = `WITH credits AS (
 SELECT c.id creditId,c.number,o.reference,o.id orderId,m.id paymentId,
 min(-c.grossCents,o.settledCents-s.grossCents
    - (SELECT sum(i.grossCents) FROM invoice i WHERE i.originalId=s.id AND i.kind='correction')
    - (SELECT coalesce(sum(r.cents),0) FROM refundDraft r WHERE r.orderId=o.id AND r.creditId<>c.id AND r.status<>'rejected')) cents
 FROM invoice c
 JOIN invoice s ON s.id=c.originalId AND s.orderId=c.orderId AND s.kind='supply' AND s.sellerId=c.sellerId
 JOIN "order" o ON o.id=s.orderId
 LEFT JOIN bankMovement m ON o.settledBy='fio:'||m.id AND m.orderId=o.id
    AND m.reason='matched' AND m.source='fio' AND m.currency='EUR' AND m.cents=o.settledCents
 WHERE c.kind='correction' AND c.grossCents<0 AND c.currency='EUR' AND s.currency='EUR'
 AND json_extract(o.snapshot,'$.invoicePolicy')='PX-SK-1'
 AND json_extract(o.snapshot,'$.terms.invoiceDelivery')='pdf-and-paper-v1'
 AND c.sellerId='36487708' AND s.grossCents=o.total
 AND c.sellerId=json_extract(c.snapshot,'$.seller.companyId')
 AND json_extract(c.snapshot,'$.reference')=o.reference AND json_extract(s.snapshot,'$.reference')=o.reference
 AND json_extract(c.snapshot,'$.buyer')=json_extract(s.snapshot,'$.buyer')
 AND o.paid=1 AND o.settledAt IS NOT NULL AND o.settledCents>0 AND o.settledCents<=s.grossCents
 AND (m.id IS NOT NULL OR (o.settledBy NOT LIKE 'fio:%' AND length(o.settledBy)>0))
 AND NOT EXISTS (SELECT 1 FROM bankMovement b WHERE b.orderId=o.id AND b.reason='reversal' AND b.reviewed IS NULL)
 AND o.id=? )`;

export async function refunds(db: D1Database, orderId: string) {
  const { results } = await db
    .prepare(
      available +
        `
   SELECT c.id creditId,c.number,coalesce(r.cents,a.cents) cents,r.id,r.status,
    CASE WHEN r.status='draft' THEN r.beneficiary END beneficiary,
    CASE WHEN r.status='draft' THEN r.iban END iban,r.instruction
   FROM invoice c LEFT JOIN credits a ON a.creditId=c.id
   LEFT JOIN refundDraft r ON r.creditId=c.id AND r.orderId=c.orderId
   WHERE c.orderId=? AND (r.id IS NOT NULL OR a.cents BETWEEN 1 AND 5000000)
   ORDER BY c.rowid`,
    )
    .bind(orderId, orderId)
    .all<Refund>();
  return results;
}

export async function prepareRefund(
  db: D1Database,
  orderId: string,
  creditId: string,
  actor: string,
  input: unknown,
  bank: Bank,
) {
  const parsed = recipient.safeParse(input);
  if (
    !actor ||
    !parsed.success ||
    !z.uuid().safeParse(creditId).success ||
    parsed.data.iban === bank.iban
  )
    return false;
  const { iban, beneficiary } = parsed.data;
  const result = await db
    .prepare(
      available +
        `
    INSERT INTO refundDraft (id,creditId,orderId,paymentId,cents,beneficiary,iban,preparedBy)
    SELECT ?,creditId,orderId,paymentId,cents,?,?,? FROM credits
    WHERE creditId=? AND cents BETWEEN 1 AND 5000000 ON CONFLICT(creditId) DO NOTHING`,
    )
    .bind(orderId, crypto.randomUUID(), beneficiary, iban, actor, creditId)
    .run();
  return result.meta.changes === 1;
}

export async function discardRefund(
  db: D1Database,
  orderId: string,
  id: string,
  actor: string,
) {
  if (!actor || !z.uuid().safeParse(id).success) return false;
  const result = await db
    .prepare(
      "DELETE FROM refundDraft WHERE orderId=? AND id=? AND status='draft' AND submittedAt IS NULL",
    )
    .bind(orderId, id)
    .run();
  return result.meta.changes === 1;
}

export async function submitRefund(
  db: D1Database,
  orderId: string,
  id: string,
  actor: string,
  bank: Bank,
  now = Date.now(),
  send: typeof fetch = fetch,
) {
  if (!actor || !z.uuid().safeParse(id).success) return "invalid";
  const ready =
    available +
    `, ready AS (
    SELECT r.id,r.iban,r.beneficiary,r.cents,a.reference,a.number FROM credits a
    JOIN refundDraft r ON r.creditId=a.creditId AND r.orderId=a.orderId AND r.paymentId IS a.paymentId
    WHERE r.id=? AND r.status='draft' AND r.submittedAt IS NULL AND r.cents=a.cents
    AND EXISTS (SELECT 1 FROM bankSync WHERE source='fio:complete' AND lastSync BETWEEN ? AND ?)
  )`;
  const ts = new Date(now).toISOString();
  const args = [orderId, id, new Date(now - 2 * 3600000).toISOString(), ts];
  const payment = await db
    .prepare(ready + " SELECT * FROM ready")
    .bind(...args)
    .first<Parameters<typeof file>[1]>();
  if (!payment) return "invalid";
  const xml = file(bank.iban, payment, now);
  if (!(await reserveFio(db, now))) return "busy";
  const claimed = await db
    .prepare(
      ready +
        ` UPDATE refundDraft SET status='submitting',submittedBy=?,submittedAt=?
    WHERE id IN (SELECT id FROM ready) AND status='draft'`,
    )
    .bind(...args, actor, ts)
    .run();
  if (claimed.meta.changes !== 1) return "invalid";
  try {
    const instruction = await upload(bank.token, xml, payment.cents, send);
    const saved = await db
      .prepare(
        "UPDATE refundDraft SET status='pending',instruction=? WHERE id=? AND status='submitting'",
      )
      .bind(instruction, id)
      .run();
    if (saved.meta.changes === 1) return "pending";
  } catch {
    await db
      .prepare(
        "UPDATE refundDraft SET status='review' WHERE id=? AND status='submitting'",
      )
      .bind(id)
      .run();
  }
  return "review";
}
