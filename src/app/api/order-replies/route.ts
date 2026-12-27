import { verifyEvent } from "@/shop/resend-event";
import { Resend, type GetReceivingEmailResponseSuccess } from "resend";
import { z } from "zod";
import getDb from "@/db";
import { recordReply } from "@/shop/conversation";
import { inboxEnabled, saveSupport, supportInbox } from "@/shop/support-mail";
import { privateText } from "@/shop/message-history";
import { EMAIL, whole } from "@/shop/contact";

const inbound = z.object({
  email_id: z.uuid(),
  message_id: z.string().min(1),
  to: z.array(z.string()),
  from: z.string(),
  cc: z.array(z.string()).nullish(),
  bcc: z.array(z.string()).nullish(),
});

function mailbox(value: string) {
  if (value.length > 512 || /[\p{Cc}\p{Cf}]/u.test(value)) return;
  const raw = value.trim();
  const named = /^(?:"[^"<>@\\]*" *|[^"<>@,:;\\]*)<([^<>]+)>$/.exec(raw);
  const address = named?.[1] ?? raw;
  if (address.length <= 254 && whole(EMAIL).test(address))
    return address.toLowerCase();
}

function messageText(text: string | null, limit: number) {
  if (!text) return;
  const lines = [];
  for (const line of text.split(/\r?\n/)) {
    if (
      /^\s*(>|-{2,}\s*(original message|pôvodná správa|forwarded message)|on .+ wrote:|dňa .+ napísal|from:|od:|--\s*$)/i.test(
        line,
      )
    )
      break;
    lines.push(line);
  }
  const body = lines.join("\n").trim();
  if (
    !body ||
    body.length > limit ||
    privateText(body) ||
    /[\u0000-\u0008\u202a-\u202e]|https?:\/\/|\b(?:verification code|one.time password|overovací kód|prihlasovací kód)\b/i.test(
      body,
    )
  )
    return;
  return body;
}

function classify(mail: GetReceivingEmailResponseSuccess, sender?: string) {
  const headers = new Map<string, string>();
  for (const [field, raw] of Object.entries(mail.headers ?? {})) {
    const name = field.toLowerCase();
    if (
      ![
        "auto-submitted",
        "precedence",
        "list-id",
        "x-autoreply",
        "authentication-results",
      ].includes(name)
    )
      continue;
    if (typeof raw !== "string" || headers.has(name)) return "review";
    const value = raw.replace(/\r?\n[ \t]+/g, " ").trim();
    if (/[\r\n]/.test(value)) return "review";
    headers.set(name, value);
  }
  const auto = headers.get("auto-submitted");
  const auth = headers.get("authentication-results") ?? "";
  if (
    (auto && auto.toLowerCase() !== "no") ||
    /^(bulk|list|junk)$/i.test(headers.get("precedence") ?? "") ||
    headers.has("list-id") ||
    headers.has("x-autoreply") ||
    /^(mailer-daemon|postmaster|(?:do[-_]?not|no)[-_]?reply)@/i.test(
      sender ?? "",
    ) ||
    /^(automatic reply|out of office|automatická odpoveď):/i.test(mail.subject)
  )
    return "ignore";
  if (
    mail.attachments.length ||
    mail.cc?.length ||
    mail.bcc?.length ||
    !/\bdmarc=pass\b/i.test(auth) ||
    /\bdmarc=(?!pass\b)/i.test(auth)
  )
    return "review";
  return "message";
}

const response = (status: number) => new Response(null, { status });

export async function POST(request: Request) {
  const key = process.env.PIXEA_INBOUND_RESEND_KEY;
  const webhookSecret = process.env.PIXEA_INBOUND_WEBHOOK_SECRET;
  if (process.env.PIXEA_ENVIRONMENT !== "production" || !key || !webhookSecret)
    return response(404);
  const resend = new Resend(key);
  const event = await verifyEvent(request, resend, webhookSecret);
  if (event instanceof Response) return event;
  if (event.type !== "email.received") return response(204);
  const parsed = inbound.safeParse(event.data);
  if (!parsed.success) return response(400);
  const { email_id, message_id, to, from, cc, bcc } = parsed.data;
  if (to.length !== 1 || cc?.length || bcc?.length) return response(204);
  const address = mailbox(to[0]);
  if (!address) return response(204);
  const support =
    inboxEnabled() &&
    (address === supportInbox || /^s-[0-9a-f]{48}@pixea\.sk$/.test(address));
  if (!support && !/^[0-9a-f]{48}@pixea\.sk$/.test(address))
    return response(204);
  const db = getDb().$client;
  const id = "resend-" + email_id;
  if (
    await db
      .prepare(
        "SELECT 1 FROM orderReply WHERE id=? UNION ALL SELECT 1 FROM supportMessage WHERE id=?",
      )
      .bind(id, email_id)
      .first()
  )
    return response(204);
  const target =
    address === supportInbox
      ? null
      : await db
          .prepare(
            support
              ? "SELECT id,contact email FROM supportThread WHERE address=? AND mailbox='info@pixea.sk'"
              : `SELECT o.id, o.email FROM orderReplyAddress r JOIN "order" o ON o.id=r.orderId
    WHERE r.address=? AND o.snapshot IS NOT NULL`,
          )
          .bind(address)
          .first<{ id: string; email: string }>();
  if (address !== supportInbox && !target) return response(204);
  const { data: mail } = await resend.emails.receiving.get(
    email_id,
    { html_format: "cid" },
    { signal: AbortSignal.timeout(8000) },
  );
  if (!mail || mail.id !== email_id || mail.message_id !== message_id)
    return response(503);
  const sender = mailbox(mail.from);
  const kind = classify(mail, sender);
  if (kind === "ignore") return response(204);
  const body =
    kind === "message" && messageText(mail.text, support ? 4000 : 2000);
  const valid =
    !!sender &&
    mail.to.length === 1 &&
    mailbox(mail.to[0]) === address &&
    mailbox(from) === sender &&
    (!target || target.email.toLowerCase() === sender);
  if (support) {
    const subject = mail.subject?.trim() ?? "";
    if (
      valid &&
      body &&
      !sender.endsWith("@pixea.sk") &&
      !privateText(subject) &&
      !/(?:verification code|one.time password|overovací kód|prihlasovací kód)/i.test(
        subject,
      ) &&
      !/[\r\n\u202a-\u202e]|https?:\/\//i.test(subject) &&
      subject.length <= 136
    )
      await saveSupport(
        db,
        email_id,
        sender,
        subject,
        body,
        message_id,
        target?.id,
      );
    else
      await db
        .prepare(
          "INSERT INTO supportMessage(id) VALUES(?) ON CONFLICT(id) DO NOTHING",
        )
        .bind(email_id)
        .run();
  } else if (
    !target ||
    !valid ||
    !body ||
    !(await recordReply(target.id, id, body))
  )
    await db
      .prepare(
        "INSERT INTO orderReply(id) VALUES(?) ON CONFLICT(id) DO NOTHING",
      )
      .bind(id)
      .run();
  return response(204);
}
