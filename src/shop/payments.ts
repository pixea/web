import { lateDays } from "./customers.ts";

type Movement = {
  id: string;
  booked: string;
  cents: number;
  currency: string;
  reference: string | null;
  sender: string | null;
  reason: string;
  version: number;
};
type Unpaid = {
  id: string;
  reference: string;
  email: string;
  total: number;
  created: string;
  payment: "transfer" | "collection";
  status: string;
  locale: "sk" | "en";
  reminded: string | null;
  /** A transfer for it has come and waits for somebody to look at it. */
  checking: number;
};
type Booked = {
  id: string;
  booked: string;
  cents: number;
  currency: string;
  reason: string;
  orderId: string | null;
  reference: string | null;
  sender: string | null;
};

/** A customer gets a reminder at most this often. */
export const remindDays = 3;
export const reminderSubject = {
  sk: "Čakáme na vašu platbu",
  en: "We’re waiting for your payment",
};

/** An order still waits for money. Cash on delivery counts too. */
const unpaid = `o.paid=0 AND o.cancelledAt IS NULL AND o.total>0 AND o.snapshot IS NOT NULL AND o.reference IS NOT NULL`;
const open = `reviewed IS NULL AND reason NOT IN ('matched','refund')`;

const waiting = `SELECT o.id,o.reference,o.email,o.total,o.created,o.status,
  json_extract(o.snapshot,'$.checkout.payment') payment,json_extract(o.snapshot,'$.locale') locale,
  (SELECT max(q.created) FROM outbox q WHERE q.orderId=o.id AND q.id LIKE 'note-%'
    AND q.subject IN ('${reminderSubject.sk}','${reminderSubject.en}')) reminded,
  EXISTS(SELECT 1 FROM bankMovement m WHERE m.orderId=o.id AND m.reviewed IS NULL) checking
  FROM "order" o WHERE ${unpaid}`;

/** The three questions of the payments page: which transfer belongs where,
 *  who has not paid, and what has come. */
export async function paymentOverview(db: D1Database, size = 100) {
  const [assign, owed, sum, recent, sync] = await db.batch([
    db.prepare(
      `SELECT id,booked,cents,currency,reference,sender,reason,decision IS NOT NULL version
      FROM bankMovement WHERE ${open} ORDER BY booked,id LIMIT 20`,
    ),
    db.prepare(`${waiting} ORDER BY o.created,o.id LIMIT ?`).bind(size),
    db.prepare(
      `SELECT count(*) orders,coalesce(sum(o.total),0) cents FROM "order" o WHERE ${unpaid}`,
    ),
    db.prepare(
      `SELECT m.id,m.booked,m.cents,m.currency,m.reason,m.sender,o.id orderId,o.reference
      FROM bankMovement m LEFT JOIN "order" o ON o.id=m.orderId ORDER BY m.booked DESC,m.id DESC LIMIT 15`,
    ),
    db.prepare("SELECT max(lastSync) at FROM bankSync"),
  ]);
  return {
    assign: assign.results as Movement[],
    unpaid: owed.results as Unpaid[],
    owed: sum.results[0] as { orders: number; cents: number },
    recent: recent.results as Booked[],
    synced: (sync.results[0] as { at: string | null }).at,
  };
}

/** Orders that wait for exactly the amount of a transfer nobody has placed. */
export async function sameAmount(
  db: D1Database,
  cents: number,
  sender?: string | null,
) {
  const rows = (
    await db
      .prepare(
        `SELECT o.reference,u.name,json_extract(o.snapshot,'$.checkout.recipient') recipient,
          json_extract(o.snapshot,'$.checkout.billing.name') billing
        FROM "order" o LEFT JOIN user u ON u.id=o.userId WHERE ${unpaid} AND o.total=? AND json_extract(o.snapshot,'$.checkout.payment')='transfer' LIMIT 20`,
      )
      .bind(cents)
      .all<Record<"reference" | "name" | "recipient" | "billing", string>>()
  ).results;
  const named = rows.filter((row) =>
    [row.name, row.recipient, row.billing].some((name) =>
      samePerson(sender, name),
    ),
  );
  return {
    references: rows.map(({ reference }) => reference),
    /** The only one of them whose customer has the sender's name. */
    named: named.length === 1 ? named[0].reference : null,
  };
}

const words = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\d]+/u)
    .filter((word) => word.length > 1);

/** Banks write names without accents and with the surname first. A surname
 *  alone is not enough. */
export function samePerson(a?: string | null, b?: string | null) {
  const [one, two] = [words(a ?? ""), words(b ?? "")].sort(
    (x, y) => x.length - y.length,
  );
  return one.length > 1 && one.every((word) => two.includes(word));
}

export const isLate = (created: string, now: number) =>
  Date.parse(created) < now - lateDays * 86_400_000;

/** Whether a customer may be reminded: they pay by transfer, nothing has come
 *  and they have not heard about it in the last days. */
export const canRemind = (
  order: Pick<Unpaid, "payment" | "reminded" | "checking">,
  now: number,
) =>
  order.payment === "transfer" &&
  !order.checking &&
  (!order.reminded ||
    Date.parse(order.reminded) < now - remindDays * 86_400_000);

export async function reminderFor(db: D1Database, id: string, now: number) {
  const order = await db
    .prepare(`${waiting} AND o.id=?`)
    .bind(id)
    .first<Unpaid>();
  if (!order || !canRemind(order, now)) return;
  const sk = order.locale === "sk";
  return {
    // The same reminder on the same day is the same email, however many people
    // press the button.
    nonce: await sameUuid(`${id}:${new Date(now).toISOString().slice(0, 10)}`),
    orderId: id,
    email: order.email,
    locale: order.locale,
    subject: reminderSubject[sk ? "sk" : "en"],
    body: sk
      ? `Dobrý deň, k objednávke ${order.reference} sme zatiaľ nedostali platbu. Platobné údaje a QR kód nájdete vo svojej objednávke. Ak ste už zaplatili, túto správu si nevšímajte.`
      : `Hello, we haven’t received the payment for order ${order.reference} yet. You’ll find the bank details and QR code in your order. If you’ve already paid, please ignore this message.`,
  };
}

async function sameUuid(text: string) {
  const hash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  ).slice(0, 16);
  hash[6] = (hash[6] & 15) | 128;
  hash[8] = (hash[8] & 63) | 128;
  const hex = Array.from(hash, (n) => n.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
