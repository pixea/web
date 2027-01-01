"use server";

import { can } from "@/lib/acl";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import getDb from "@/db";
import { EMAIL, whole } from "@/shop/contact";
import { canReply, replyMetadata, markHandled } from "@/shop/support-mail";
import { flush } from "@/shop/mail";
import { messageHistory, privateText } from "@/shop/message-history";

export async function history(input: string, page: number) {
  if (
    !can((await auth())?.user, "backOffice") ||
    typeof input !== "string" ||
    input.length > 254
  )
    return [];
  return messageHistory(getDb().$client, input, page);
}

export async function resolveInbound(reference: string) {
  if (!can((await auth())?.user, "backOffice")) return;
  const saved = await getDb()
    .$client.prepare(
      "UPDATE orderReply SET reviewed=? WHERE id=? AND body IS NULL AND reviewed IS NULL",
    )
    .bind(new Date().toISOString(), "resend-" + reference)
    .run();
  revalidatePath("/[locale]/orders/attention", "page");
  return saved.meta.changes === 1;
}

const draft = z.object({
  nonce: z.uuid(),
  replyId: z.uuid().optional(),
  orderId: z.string().min(1).max(64).nullable(),
  email: z.string().trim().max(254).regex(whole(EMAIL)).toLowerCase(),
  locale: z.enum(["sk", "en"]),
  subject: z
    .string()
    .trim()
    .min(1)
    .max(140)
    .regex(/^[^\r\n]+$/),
  body: z.string().trim().min(1).max(2000),
});

export async function send(input: z.input<typeof draft>) {
  if (
    !can((await auth())?.user, "backOffice") ||
    process.env.PIXEA_ENVIRONMENT === "preview" ||
    !process.env.AUTH_RESEND_KEY
  )
    return "invalid";
  const parsed = draft.safeParse(input);
  if (!parsed.success) return "invalid";
  const { nonce, email, locale, orderId, subject, body, replyId } = parsed.data;
  if (privateText(subject) || privateText(body)) return "private";
  const db = getDb().$client;
  if (replyId) {
    if (orderId || !canReply()) return "invalid";
    const target = await replyMetadata(db, replyId);
    if (!target || target.contact !== email || target.subject !== subject)
      return "invalid";
  }
  const id = (orderId ? "note-" : "direct-") + nonce;
  const created = new Date().toISOString();
  const result = await (
    orderId
      ? db
          .prepare(
            `INSERT INTO outbox(id,orderId,staff,status,revision,note,subject,locale,created)
    SELECT ?,id,0,status,revision,?,?,?,? FROM "order"
    WHERE id=? AND email=? AND snapshot IS NOT NULL AND reference IS NOT NULL AND total IS NOT NULL AND cancelledAt IS NULL
    ON CONFLICT(id) DO NOTHING`,
          )
          .bind(id, body, subject, locale, created, orderId, email)
      : db
          .prepare(
            "INSERT INTO directMail(id,recipient,locale,subject,note,created,replyId) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
          )
          .bind(id, email, locale, subject, body, created, replyId ?? null)
  ).run();
  if (result.meta.changes) {
    if (replyId) await markHandled(db, replyId).run();
    await flush(orderId ?? id);
  }
  const saved = await (
    orderId
      ? db
          .prepare(
            `SELECT q.sent FROM outbox q JOIN "order" o ON o.id=q.orderId WHERE q.id=? AND q.orderId=? AND o.email=? AND q.note=? AND q.subject=? AND q.locale=?`,
          )
          .bind(id, orderId, email, body, subject, locale)
      : db
          .prepare(
            "SELECT sent FROM directMail WHERE id=? AND recipient=? AND note=? AND subject=? AND locale=? AND replyId IS ?",
          )
          .bind(id, email, body, subject, locale, replyId ?? null)
  ).first<{ sent: string | null }>();
  if (!saved) return "invalid";
  revalidatePath("/[locale]/orders", "layout");
  return saved.sent ? "sent" : "pending";
}
