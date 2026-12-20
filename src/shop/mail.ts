import { eq, and } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import db from "@/db";
import { messages, orders, verificationTokens } from "@/db/schema";
import { deliver } from "@/emails";
import { money } from "./pricing";
import { labels } from "./labels";

export const tokenDigest = (token: string) =>
  createHash("sha256")
    .update(token + process.env.AUTH_SECRET)
    .digest("hex");
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export async function flush(orderId: string) {
  const store = db();
  const pending = await store
    .select()
    .from(messages)
    .where(and(eq(messages.orderId, orderId), eq(messages.sent, false)));
  if (!pending.length) return;
  const order = await store.query.orders.findFirst({
    where: eq(orders.id, orderId),
  });
  if (!order) return;
  await Promise.all(
    pending.map(async (m) => {
      try {
        const origin = process.env.AUTH_URL,
          staff = process.env.PIXEA_STAFF_EMAIL;
        if (!origin || !process.env.AUTH_SECRET || (m.staff && !staff))
          throw new Error("Missing mail settings");
        const locale = m.staff ? "sk" : order.snapshot.locale;
        const t = labels[locale];
        const subject =
          "Pixea #" +
          order.reference +
          " · " +
          (m.revision === 0 ? t.confirmed : t.status[m.status]);
        let href = origin + "/sk/objednavky/" + order.id;
        if (!m.staff) {
          const token = randomBytes(32).toString("hex");
          const hours = Math.min(
            48,
            Math.max(1, Number(process.env.PIXEA_LINK_HOURS) || 24),
          );
          await store.insert(verificationTokens).values({
            identifier: order.email,
            token: tokenDigest(token),
            expires: new Date(Date.now() + hours * 3600000),
          });
          href = origin + "/api/view/" + order.id + "?token=" + token;
        }
        const text = [
          subject,
          money(order.total, locale),
          t[order.snapshot.checkout.payment],
          m.note,
          !m.staff && m.status === "delivered" && !m.noteOnly ? t.ask : "",
        ]
          .filter(Boolean)
          .join("\n");
        const button = m.staff ? "Otvoriť objednávku" : t.view;
        await deliver(
          m.staff ? staff! : order.email,
          subject,
          "<p>" +
            escape(text).replaceAll("\n", "<br>") +
            '</p><a style="display:inline-block;background:#1754b4;color:white;padding:14px 22px;border-radius:10px" href="' +
            escape(href) +
            '">' +
            button +
            "</a>",
          text + "\n" + button + " " + href,
          m.id,
        );
        await store
          .update(messages)
          .set({ sent: true })
          .where(eq(messages.id, m.id));
      } catch {
        console.warn("Order notification pending", m.id);
      }
    }),
  );
}
