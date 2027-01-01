import { recoverOrder } from "@/shop/checkout";
import { saved } from "@/shop/accounting/month";
import { db, type Grant } from "./oauth";
import { exportResult } from "./report";
import type { Outcome } from "./outcome";

// The durable record only needs the human-visible review and lookup keys.
// Never retain a replayable request, original attachment URL or phone token.
export type Receipt = {
  started: number;
  operationId: string;
  review: unknown;
  orderId?: string;
  revision?: string | number;
  period?: string;
};

export function receipt(args: unknown, review: unknown): Receipt {
  const { orderId, revision, period } = args as Record<string, unknown>;
  return {
    started: Date.now(),
    operationId: crypto.randomUUID(),
    review,
    orderId: typeof orderId === "string" ? orderId : undefined,
    revision:
      typeof revision === "string" || typeof revision === "number"
        ? revision
        : undefined,
    period: typeof period === "string" ? period : undefined,
  };
}

// A match must prove the requested effect. A similar current order status
// alone is insufficient. None of these probes can repeat a business write.
export async function confirmed(
  tool: string,
  r: Receipt,
  grant: Grant,
): Promise<Outcome | undefined> {
  const { revision, orderId, operationId, period } = r;
  const done = (result: unknown): Outcome => ({ state: "completed", result });
  if (grant.server === "customer") {
    if (tool === "checkout" && typeof revision === "string") {
      const order = await recoverOrder(revision);
      if ("id" in order)
        return done({
          ...order,
          receipt: grant.origin + "/en/receipt/" + order.id,
        });
    }
    if (tool === "reply_to_shop" && orderId) {
      const row = await db()
        .prepare("SELECT 1 FROM orderReply WHERE orderId=? AND id=?")
        .bind(orderId, "web-" + operationId)
        .first();
      if (row) return done({ sent: true });
    }
  }
  if (grant.server !== "admin") return;
  if (tool === "export_month" && period && typeof revision === "string") {
    const edition = await saved(db(), period, revision);
    if (edition) return done(exportResult(grant.origin, period, edition));
  }
  if (tool === "update_order" && orderId && typeof revision === "number") {
    const row = await db()
      .prepare(
        "SELECT status,revision FROM outbox WHERE orderId=? AND revision=? AND id IN (?,?)",
      )
      .bind(orderId, revision + 1, operationId, "note-" + operationId)
      .first();
    if (row) return done(row);
  }
  if (tool === "send_message") {
    const row = await (
      orderId
        ? db()
            .prepare("SELECT sent FROM outbox WHERE orderId=? AND id=?")
            .bind(orderId, "note-" + operationId)
        : db()
            .prepare("SELECT sent FROM directMail WHERE id=?")
            .bind("direct-" + operationId)
    ).first();
    if (row)
      return row.sent ? done("sent") : { state: "queued", result: "pending" };
  }
}
