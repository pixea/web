import { runPacketa } from "../src/shop/packeta.ts";
import { liveMcp, machinePaths, machineRequest } from "../mcp/paths.mjs";
import { abandonedMail } from "../src/shop/outbox.ts";
import { sweep } from "./storage.mjs";
import { reconcileDeliveries } from "../src/shop/verteco/queue.ts";
import { runInvoices } from "../src/shop/invoices/run.ts";
import { captureLastMonth } from "../src/shop/accounting/month.ts";
import { fioCron, pollFio } from "../src/shop/fio.ts";
import app from "../streaming/worker.js";
export * from "../streaming/worker.js";
import { attached, forApi } from "../src/emails/template.ts";
import { runRetention, unsubscribe } from "./notifications.mjs";

async function recoverMail(env, ctx, now) {
  if (!env.AUTH_RESEND_KEY) return;
  const messages = await abandonedMail(env.DB, now);
  if (!messages.length) return;
  // Run the existing Next mail composer with its own request-scoped bindings.
  const response = await app.fetch(
    new Request("https://pixea.sk/api/internal/order-mail", { method: "POST" }),
    { ...env, recoverOrderMail: () => messages },
    ctx,
  );
  if (response.status !== 204) throw Error("Order mail recovery unavailable");
  console.log("Order mail recovery candidates", messages.length);
}

export default {
  ...app,
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (env.PIXEA_ENVIRONMENT === "production") {
      if (machinePaths.includes(path))
        return machineRequest(request, env, (clean) =>
          app.fetch(clean, env, ctx),
        );
      if (path === "/api/connections") {
        if (!liveMcp(url.origin, env))
          return new Response(null, { status: 404 });
        // Derive the consent origin from the verified Worker URL, never from
        // a client or proxy override. Keep the browser session and Access JWT.
        const headers = new Headers(request.headers);
        headers.delete("x-forwarded-host");
        headers.set("host", url.host);
        headers.set("x-forwarded-proto", "https");
        return app.fetch(new Request(request, { headers }), env, ctx);
      }
    }
    if (path === "/api/unsubscribe-bag") return unsubscribe(request, env);
    return app.fetch(request, env, ctx);
  },
  async scheduled(event, env, ctx) {
    if (env.PIXEA_ENVIRONMENT !== "production") return;
    if (event.cron === "*/5 * * * *") {
      const now = event.scheduledTime;
      // The hourly run already visits a page and handles global maintenance.
      if (
        env.PIXEA_RETENTION === "apply" &&
        new Date(now).getUTCMinutes() !== 0
      )
        ctx.waitUntil(
          sweep(env, now, true, false).then((summary) =>
            console.log("Photo retention", summary),
          ),
        );
      await recoverMail(env, ctx, now);
      return;
    }
    if (event.cron === fioCron) {
      const result = await pollFio(env);
      await runPacketa(env).catch(() =>
        console.warn("Packeta queue unavailable"),
      );
      if (result === "synced") await runInvoices(env);
      if (
        ["configuration", "mismatch", "unavailable", "needs-review"].includes(
          result,
        )
      )
        console.warn("Fio", result);
      return;
    }
    if (event.cron === "0 * * * *") {
      await runInvoices(env);
      await reconcileDeliveries(env).catch(() =>
        console.warn("Verteco status unavailable"),
      );
    }
    const now = event.scheduledTime;
    if (event.cron === "17 3 * * *")
      await captureLastMonth(env.DB, now).catch(() =>
        console.warn("Monthly accounting copy unavailable"),
      );
    const summary = await runRetention(
      env,
      now,
      env.PIXEA_RETENTION === "apply",
      event.cron === "17 3 * * *",
      env.PIXEA_NOTICES === "enabled" &&
        (async (key, to, subject, text, headers, html) => {
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: "Bearer " + env.AUTH_RESEND_KEY,
              "Content-Type": "application/json",
              "Idempotency-Key": key,
            },
            body: JSON.stringify({
              from: "Pixea <no-reply@pixea.sk>",
              to,
              subject,
              text,
              html,
              attachments: html && forApi(attached),
              headers,
            }),
          });
          if (!response.ok)
            throw Error("Notice delivery failed " + response.status);
        }),
    );
    console.log("Photo retention", summary);
  },
};
