import { verifyEvent } from "@/shop/resend-event";
import { receiveMail } from "@/shop/received-mail";
import { Resend } from "resend";

export async function POST(request: Request) {
  const key = process.env.PIXEA_INBOUND_RESEND_KEY;
  const webhookSecret = process.env.PIXEA_INBOUND_WEBHOOK_SECRET;
  if (
    process.env.PIXEA_ENVIRONMENT !== "production" ||
    !key ||
    !webhookSecret ||
    webhookSecret === process.env.PIXEA_SENT_WEBHOOK_SECRET
  )
    return new Response(null, { status: 404 });
  const resend = new Resend(key);
  const event = await verifyEvent(request, resend, webhookSecret);
  if (event instanceof Response) return event;
  if (event.type === "email.received") return receiveMail(resend, event.data);
  return new Response(null, { status: 200 });
}
