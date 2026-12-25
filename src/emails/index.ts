import { Resend } from "resend";

export function getResend() {
  // Preview deployments must never fall back to the production credential.
  const apiKey =
    process.env.PIXEA_ENVIRONMENT === "preview"
      ? process.env.PIXEA_PREVIEW_RESEND_KEY
      : process.env.AUTH_RESEND_KEY;
  if (!apiKey) throw new Error("Missing Resend key for this environment");
  return new Resend(apiKey);
}
