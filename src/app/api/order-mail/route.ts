import { getResend } from "@/emails";
import { confirmSent } from "@/shop/accepted-mail";
import { verifyEvent } from "@/shop/resend-event";

export async function POST(request: Request) {
  const secret = process.env.PIXEA_SENT_WEBHOOK_SECRET;
  if (
    process.env.PIXEA_ENVIRONMENT !== "production" ||
    !secret ||
    !process.env.AUTH_RESEND_KEY ||
    secret === process.env.PIXEA_INBOUND_WEBHOOK_SECRET ||
    secret === process.env.PIXEA_RESEND_WEBHOOK_SECRET
  )
    return new Response(null, { status: 404 });
  const event = await verifyEvent(request, getResend(), secret);
  if (event instanceof Response) return event;
  if (event.type === "email.sent") await confirmSent(event.data);
  return new Response(null, { status: 200 });
}
