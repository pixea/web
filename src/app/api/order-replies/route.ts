import { Resend, type GetReceivingEmailResponseSuccess } from "resend";
import { z } from "zod";
import getDb from "@/db";
import { recordReply } from "@/shop/conversation";
import { replyDomain } from "@/shop/reply-address";

const inbound = z.object({
  email_id: z.uuid(),
  message_id: z.string().min(1),
  to: z.array(z.string()),
  from: z.string(),
});

function messageText(text: string | null) {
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
    body.length > 2000 ||
    /[\u0000-\u0008]|https?:\/\/|\/auth\?|[A-Z0-9]{4}-[A-Z0-9]{4}|\b[A-Za-z0-9_-]{43,}\b/.test(
      body,
    )
  )
    return;
  return body;
}

function classify(mail: GetReceivingEmailResponseSuccess) {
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
    /^(mailer-daemon|postmaster|no-reply)@/i.test(mail.from) ||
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
  if (!request.body || Number(request.headers.get("content-length")) > 65536)
    return response(413);
  const resend = new Resend(key);
  let event;
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0,
      payload = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 65536) return response(413);
      payload += decoder.decode(value, { stream: true });
    }
    event = resend.webhooks.verify({
      webhookSecret,
      payload: payload + decoder.decode(),
      headers: {
        id: request.headers.get("svix-id") ?? "",
        timestamp: request.headers.get("svix-timestamp") ?? "",
        signature: request.headers.get("svix-signature") ?? "",
      },
    });
  } catch {
    return response(401);
  }
  if (event.type !== "email.received") return response(204);
  const parsed = inbound.safeParse(event.data);
  if (!parsed.success) return response(400);
  const { email_id, message_id, to, from } = parsed.data;
  const address = to
    .find((value) => value.toLowerCase().endsWith("@" + replyDomain))
    ?.toLowerCase();
  if (!address) return response(204);
  const id = "resend-" + email_id;
  const db = getDb().$client;
  if (await db.prepare("SELECT 1 FROM orderReply WHERE id=?").bind(id).first())
    return response(204);
  const order = await db
    .prepare(
      `SELECT o.id, o.email FROM orderReplyAddress r JOIN "order" o ON o.id=r.orderId
    WHERE r.address=? AND o.snapshot IS NOT NULL`,
    )
    .bind(address)
    .first<{ id: string; email: string }>();
  if (!order) return response(204);
  const { data: mail } = await resend.emails.receiving.get(
    email_id,
    { html_format: "cid" },
    { signal: AbortSignal.timeout(8000) },
  );
  if (!mail || mail.id !== email_id || mail.message_id !== message_id)
    return response(503);
  const kind = classify(mail);
  if (kind === "ignore") return response(204);
  const body = kind === "message" && messageText(mail.text);
  if (
    body &&
    to.length === 1 &&
    mail.to.length === 1 &&
    mail.to[0].toLowerCase() === address &&
    mail.from.toLowerCase() === order.email.toLowerCase() &&
    from.toLowerCase() === mail.from.toLowerCase() &&
    (await recordReply(order.id, id, body))
  )
    return response(204);
  await db
    .prepare("INSERT INTO orderReply(id) VALUES(?) ON CONFLICT(id) DO NOTHING")
    .bind(id)
    .run();
  return response(204);
}
