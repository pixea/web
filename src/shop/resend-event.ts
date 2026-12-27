import type { Resend } from "resend";

export function webhookSecret() {
  return (
    process.env.PIXEA_RESEND_WEBHOOK_SECRET ??
    process.env.PIXEA_INBOUND_WEBHOOK_SECRET
  );
}

export async function verifyEvent(
  request: Request,
  resend: Resend,
  webhookSecret: string,
) {
  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signature = request.headers.get("svix-signature");
  if (!id || !timestamp || !signature || !request.body)
    return new Response(null, { status: 401 });
  if (Number(request.headers.get("content-length")) > 65536)
    return new Response(null, { status: 413 });
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0,
      payload = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 65536) return new Response(null, { status: 413 });
      payload += decoder.decode(value, { stream: true });
    }
    const event = resend.webhooks.verify({
      webhookSecret,
      payload: payload + decoder.decode(),
      headers: { id, timestamp, signature },
    });
    if (typeof event?.type !== "string")
      return new Response(null, { status: 400 });
    return event;
  } catch {
    return new Response(null, { status: 401 });
  }
}
