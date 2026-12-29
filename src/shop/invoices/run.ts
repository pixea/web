import { forApi } from "../../emails/template.ts";
import { enabled, reconcileAdvances } from "./ledger.ts";
import { notifyInvoices } from "./notice.ts";

type Environment = {
  DB: D1Database;
  PIXEA_INVOICES?: string;
  PIXEA_ENVIRONMENT?: string;
  PIXEA_MAIL_ORIGIN?: string;
  AUTH_RESEND_KEY?: string;
};

export async function runInvoices(env: Environment) {
  if (!enabled(env)) return;
  try {
    const { failed } = await reconcileAdvances(env.DB);
    if (failed) console.warn("Advance invoices needing review", failed);
    if (!env.AUTH_RESEND_KEY || !env.PIXEA_MAIL_ORIGIN) return;
    await notifyInvoices(
      env.DB,
      env.PIXEA_MAIL_ORIGIN,
      async (payload, key) => {
        const { replyTo, attachments, ...email } = payload;
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.AUTH_RESEND_KEY,
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
          body: JSON.stringify({
            ...email,
            attachments: attachments && forApi(attachments),
            reply_to: replyTo,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw Error("Invoice notification failed");
        return { data: await response.json<{ id: string }>(), error: null };
      },
    );
  } catch {
    console.error("Invoice processing failed");
  }
}
