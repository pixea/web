import { machinePaths, machineRequest } from "../mcp/paths.mjs";
import { DurableObject } from "cloudflare:workers";
import { withPersonas } from "./personas.mjs";
import app from "../streaming/worker.js";
export * from "../streaming/worker.js";
import { day } from "./storage.mjs";
import { attached, forApi } from "../src/emails/template.ts";
import { runRetention, unsubscribe } from "./notifications.mjs";

// Only the persistent dev preview exports this class. All feature previews
// use the same test data, so they must not install independent timers.
export class PreviewRetention extends DurableObject {
  async start() {
    if ((await this.ctx.storage.getAlarm()) === null)
      await this.ctx.storage.setAlarm(Date.now() + 1000);
  }

  async alarm() {
    const { env } = this;
    if (env.PIXEA_ENVIRONMENT !== "preview" || env.AUTH_RESEND_KEY)
      throw Error("Unexpected preview environment");
    const now = Date.now();
    const hour = 3600000;
    await this.ctx.storage.setAlarm(now + hour);
    const last = await this.ctx.storage.get("lastNotices");
    const daily = !last || Math.floor(now / day) > Math.floor(last / day);
    const summary = await runRetention(
      {
        DB: env.DB,
        AUTH_SECRET: env.AUTH_SECRET,
        PHOTOS: env.PHOTOS,
        PIXEA_ENVIRONMENT: "preview",
        PIXEA_STAFF_EMAIL: "info@pixea.sk",
      },
      now,
      true,
      daily,
      env.PIXEA_PREVIEW_RESEND_KEY &&
        (async (key, to, subject, text, headers, html) => {
          if (to.endsWith("@personas.example.invalid")) return;
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: "Bearer " + env.PIXEA_PREVIEW_RESEND_KEY,
              "Content-Type": "application/json",
              "Idempotency-Key": "preview-" + key,
            },
            body: JSON.stringify({
              from: "Pixea <no-reply@pixea.sk>",
              to,
              subject: "[Preview] " + subject,
              text,
              html,
              attachments: html && forApi(attached),
              headers,
            }),
          });
          if (!response.ok)
            throw Error("Preview notice delivery failed " + response.status);
        }),
    );
    console.log("Preview photo retention", summary);
    if ((daily || summary.failed) && !env.PIXEA_PREVIEW_RESEND_KEY)
      throw Error("Missing preview mail key");
    if (daily) await this.ctx.storage.put("lastNotices", now);
  }
}

export default {
  ...app,
  fetch(request, env, ctx) {
    if (machinePaths.includes(new URL(request.url).pathname))
      return machineRequest(request, env, (req) => app.fetch(req, env, ctx));
    if (new URL(request.url).pathname === "/api/unsubscribe-bag")
      return unsubscribe(request, env);
    if (
      env.PIXEA_ENVIRONMENT === "preview" &&
      request.method === "GET" &&
      request.headers.get("Accept")?.includes("text/html")
    ) {
      ctx.waitUntil(
        ctx.exports.PreviewRetention.getByName("shared-preview").start(),
      );
    }
    return withPersonas(request, env, (req) => app.fetch(req, env, ctx));
  },
};
