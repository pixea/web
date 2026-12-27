import { reconcileDeliveries } from "../src/shop/verteco/queue.ts";
import { runInvoices } from "../src/shop/invoices/run.ts";
import { fioCron, pollFio } from "../src/shop/fio.ts";
import app from "../streaming/worker.js";
export * from "../streaming/worker.js";
import { sweep } from "./storage.mjs";
import { notify, unsubscribe } from "./notifications.mjs";

export default {
  ...app,
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname === "/api/unsubscribe-bag")
      return unsubscribe(request, env);
    return app.fetch(request, env, ctx);
  },
  async scheduled(event, env) {
    if (env.PIXEA_ENVIRONMENT !== "production") return;
    if (event.cron === fioCron) {
      const result = await pollFio(env);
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
      await reconcileDeliveries(env).catch(() => console.warn("Verteco status unavailable"));
    }
    const now = event.scheduledTime;
    const summary = await sweep(env, now, env.PIXEA_RETENTION === "apply");
    console.log("Photo retention", summary);
    if (
      env.PIXEA_NOTICES === "enabled" &&
      (event.cron === "17 3 * * *" || summary.failed)
    )
      await notify(
        env,
        now,
        async (key, to, subject, text, headers, html) => {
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
              headers,
            }),
          });
          if (!response.ok)
            throw Error("Notice delivery failed " + response.status);
        },
        summary.failed,
        event.cron === "17 3 * * *",
      );
  },
};
