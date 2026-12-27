import { Resend } from "resend";
import { z } from "zod";
import getDb from "@/db";
import { flush } from "./mail";
import { queue } from "./outbox";

const receipt = z.object({
  email_id: z.uuid(),
  tags: z.object({ pixea: z.uuid() }),
  from: z.string(),
  to: z.tuple([z.string()]),
  subject: z.string(),
});

type Envelope = {
  id: string;
  scope: string;
  staff: number;
  tag: string;
  sender: string;
  recipient: string;
  subject: string;
};

const envelope = `id,tag,json_extract(payload,'$.from') sender,
  json_extract(payload,'$.to') recipient,json_extract(payload,'$.subject') subject`;

export const acceptedEvents = new Set([
  "email.sent",
  "email.delivered",
  "email.opened",
  "email.clicked",
  "email.complained",
  "email.bounced",
  "email.delivery_delayed",
]);

export async function confirmSent(evidence: unknown) {
  const id = await acceptMail(getDb().$client, evidence);
  if (id) await flush(id);
}

async function acceptMail(db: D1Database, evidence: unknown) {
  const parsed = receipt.safeParse(evidence);
  if (!parsed.success) return;
  const { email_id, tags, from, to, subject } = parsed.data;
  const { results } = await db
    .prepare(
      `SELECT ${envelope},orderId scope,staff FROM outbox WHERE tag=? AND sent IS NULL AND json_valid(payload)
    UNION ALL SELECT ${envelope},id scope,0 FROM directMail WHERE tag=? AND sent IS NULL AND json_valid(payload)`,
    )
    .bind(tags.pixea, tags.pixea)
    .all<Envelope>();
  if (results.length !== 1) return;
  const row = results[0];
  if (row.sender !== from || row.recipient !== to[0] || row.subject !== subject)
    return;
  const { table, head } = queue(row.scope);
  const updated = await db
    .prepare(
      `UPDATE ${table} SET providerId=?,sent=?,payload=NULL,lease=NULL
    WHERE id=? AND tag=? AND sent IS NULL AND id=(${head})`,
    )
    .bind(
      email_id,
      new Date().toISOString(),
      row.id,
      row.tag,
      row.scope,
      row.staff,
    )
    .run();
  if (updated.meta.changes) return row.scope;
}

export async function recoverMail(
  db: D1Database,
  scope: string,
  staff: number,
) {
  const key = process.env.PIXEA_INBOUND_RESEND_KEY;
  if (process.env.PIXEA_ENVIRONMENT !== "production" || !key) return;
  const { table, head } = queue(scope);
  const row = await db
    .prepare(
      `SELECT ${envelope} FROM ${table}
    WHERE id=(${head}) AND tag IS NOT NULL AND json_valid(payload)
    AND (lease IS NULL OR tried<?)`,
    )
    .bind(scope, staff, new Date(Date.now() - 120000).toISOString())
    .first<Envelope>();
  if (!row) return;
  const resend = new Resend(key);
  const options = { signal: AbortSignal.timeout(8000) };
  const list = await resend.emails.list({ limit: 100 }, options);
  const candidates = list.data?.data.filter(
    (m) =>
      m.from === row.sender &&
      m.to.length === 1 &&
      m.to[0] === row.recipient &&
      m.subject === row.subject,
  );
  if (!candidates?.length || candidates.length > 3) return;
  const matches = [];
  for (const candidate of candidates) {
    const { data: mail } = await resend.emails.get(candidate.id, options);
    if (!mail || mail.id !== candidate.id) return;
    const tags = mail.tags?.filter((t) => t.name === "pixea");
    if (tags?.length !== 1 || tags[0].value !== row.tag) continue;
    if (!acceptedEvents.has("email." + mail.last_event)) return;
    matches.push({
      email_id: mail.id,
      tags: { pixea: row.tag },
      from: mail.from,
      to: mail.to,
      subject: mail.subject,
    });
  }
  if (matches.length === 1) return acceptMail(db, matches[0]);
}
