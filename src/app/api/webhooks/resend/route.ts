import { Resend } from "resend";
import { getResend } from "@/emails";
import { acceptedEvents, confirmSent } from "@/shop/accepted-mail";
import { receiveMail } from "@/shop/received-mail";
import { verifyEvent, webhookSecret } from "@/shop/resend-event";

export async function POST(request: Request) {
  const secret = webhookSecret();
  if (
    process.env.PIXEA_ENVIRONMENT !== "production" ||
    !secret ||
    !process.env.AUTH_RESEND_KEY ||
    secret === process.env.PIXEA_SENT_WEBHOOK_SECRET
  )
    return new Response(null, { status: 404 });
  const event = await verifyEvent(request, getResend(), secret);
  if (event instanceof Response) return event;
  if (event.type === "email.received") {
    const key = process.env.PIXEA_INBOUND_RESEND_KEY;
    if (!key) return new Response(null, { status: 503 });
    return receiveMail(new Resend(key), event.data);
  }
  if (acceptedEvents.has(event.type)) await confirmSent(event.data);
  return new Response(null, { status: 200 });
}
