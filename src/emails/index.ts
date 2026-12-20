import { Resend } from "resend";

export function getResend() {
  const apiKey = process.env.AUTH_RESEND_KEY;
  if (!apiKey) throw new Error("Missing AUTH_RESEND_KEY");
  return new Resend(apiKey);
}
