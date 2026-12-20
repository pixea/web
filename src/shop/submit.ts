import db from "@/db";
import type { ActiveCart } from "@/db/cart";
import type { Snapshot } from "./model";

// One transaction reserves the reviewed cart and optional reward, records the
// order and both notifications, then rotates the upload prefix for the next job.
export async function commitOrder(
  owner: string,
  cart: ActiveCart,
  snapshot: Snapshot,
  total: number,
  reference: string,
  rewardId: string | null,
) {
  const DB = db().$client;
  const id = crypto.randomUUID();
  const { email, phone, address, delivery, destination } = snapshot.checkout;
  const userId = cart.source === "user" ? cart.userId : null;
  const matches = userId
    ? 'SELECT 1 FROM "user" WHERE id=? AND cart=?'
    : 'SELECT 1 FROM "guest-cart" WHERE id=? AND content=?';
  const empty = {
    id: cart.content.id,
    uploadId: crypto.randomUUID(),
    saved: new Date().toISOString(),
  };
  const items = snapshot.lines.map((line) => ({
    ...line.item,
    id: line.id,
    price: (line.price - line.discount) / 100,
  }));
  const statements = [
    DB.prepare(
      `INSERT INTO "order" (id,reference,email,owner,total,snapshot,userId,phone,items,delivery,deliveryAddress)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (${matches})
    AND (? IS NULL OR EXISTS (SELECT 1 FROM feedback WHERE orderId=? AND email=? AND redeemedBy IS NULL))`,
    ).bind(
      id,
      reference,
      email,
      owner,
      total,
      JSON.stringify(snapshot),
      userId,
      phone,
      JSON.stringify(items),
      JSON.stringify({ type: delivery, destination }),
      JSON.stringify(address ?? {}),
      userId ?? cart.content.id,
      JSON.stringify(cart.content),
      rewardId,
      rewardId,
      email,
    ),
    userId
      ? DB.prepare(
          'UPDATE "user" SET cart=NULL WHERE id=? AND EXISTS (SELECT 1 FROM "order" WHERE id=?)',
        ).bind(userId, id)
      : DB.prepare(
          'UPDATE "guest-cart" SET content=? WHERE id=? AND EXISTS (SELECT 1 FROM "order" WHERE id=?)',
        ).bind(JSON.stringify(empty), cart.content.id, id),
    DB.prepare(
      'UPDATE feedback SET redeemedBy=? WHERE orderId=? AND EXISTS (SELECT 1 FROM "order" WHERE id=?)',
    ).bind(id, rewardId, id),
    ...[0, 1].map((staff) =>
      DB.prepare(
        'INSERT INTO outbox (id,orderId,staff,status,revision) SELECT ?,id,?,status,0 FROM "order" WHERE id=?',
      ).bind(crypto.randomUUID(), staff, id),
    ),
  ];
  const [result] = await DB.batch(statements);
  return result.meta.changes === 1 ? id : null;
}
