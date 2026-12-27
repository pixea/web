import type { Resend } from "resend";

export async function verifyEvent(
  request: Request,
  resend: Resend,
  webhookSecret: string,
) {
  if (!request.body || Number(request.headers.get("content-length")) > 65536)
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
    return resend.webhooks.verify({
      webhookSecret,
      payload: payload + decoder.decode(),
      headers: {
        id: request.headers.get("svix-id") ?? "",
        timestamp: request.headers.get("svix-timestamp") ?? "",
        signature: request.headers.get("svix-signature") ?? "",
      },
    });
  } catch {
    return new Response(null, { status: 401 });
  }
}
