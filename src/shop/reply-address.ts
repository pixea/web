import { randomBytes } from "node:crypto";
import getDb from "@/db";
import { webhookSecret } from "./resend-event";

export const replyDomain = "pixea.sk";

export async function replyAddress(id: string) {
  if (
    process.env.PIXEA_ENVIRONMENT !== "production" ||
    process.env.PIXEA_REPLY_DOMAIN !== replyDomain ||
    !process.env.PIXEA_INBOUND_RESEND_KEY ||
    !webhookSecret()
  )
    return;
  const db = getDb().$client;
  await db
    .prepare(
      "INSERT INTO orderReplyAddress(orderId,address) VALUES(?,?) ON CONFLICT(orderId) DO NOTHING",
    )
    .bind(id, randomBytes(24).toString("hex") + "@" + replyDomain)
    .run();
  return db
    .prepare("SELECT address FROM orderReplyAddress WHERE orderId=?")
    .bind(id)
    .first<string>("address");
}
