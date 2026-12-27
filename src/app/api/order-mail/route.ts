import getDb from "@/db";
import { getResend } from "@/emails";
import { acceptMail } from "@/shop/accepted-mail";
import { flush } from "@/shop/mail";
import { verifyEvent } from "@/shop/resend-event";

export async function POST(request: Request) {
  const secret = process.env.PIXEA_SENT_WEBHOOK_SECRET;
  if (
    process.env.PIXEA_ENVIRONMENT !== "production" ||
    !secret ||
    !process.env.AUTH_RESEND_KEY
  )
    return new Response(null, { status: 404 });
  const event = await verifyEvent(request, getResend(), secret);
  if (event instanceof Response) return event;
  if (event.type === "email.sent") {
    const id = await acceptMail(getDb().$client, event.data);
    if (id) await flush(id);
  }
  return new Response(null, { status: 204 });
}
