import { Resend } from "resend";

export function getResend() {
  const apiKey = process.env.AUTH_RESEND_KEY;
  if (!apiKey) throw new Error("Missing AUTH_RESEND_KEY");
  return new Resend(apiKey);
}

export const from = "Pixea <no-reply@pixea.sk>";
export const replyTo = "Pixea <info@pixea.sk>";

export async function deliver(
  to: string,
  subject: string,
  html: string,
  text: string,
  id?: string,
) {
  if (
    process.env.PIXEA_TEST_MAIL === "1" &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      process.env.AUTH_URL ?? "",
    )
  ) {
    console.info("PIXEA_TEST_MAIL", JSON.stringify({ to, subject, text }));
    return;
  }
  if (!process.env.AUTH_RESEND_KEY)
    throw new Error("Missing mail configuration");
  const result = await getResend().emails.send(
    { from, replyTo, to, subject, html, text },
    id ? { idempotencyKey: id } : undefined,
  );
  if (result.error) throw new Error("Mail provider rejected message");
}
