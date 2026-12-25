import { Resend } from "resend";

export function getResend() {
  if (process.env.PIXEA_ENVIRONMENT === "preview") {
    throw new Error("Live email is disabled in branch previews");
  }
  const apiKey = process.env.AUTH_RESEND_KEY;
  if (!apiKey) throw new Error("Missing AUTH_RESEND_KEY");
  return new Resend(apiKey);
}
