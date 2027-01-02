import type { ShoppingCart } from "../db/validation.ts";

const filled = (cart: ShoppingCart | null) =>
  !!cart?.items?.some((item) => item.files?.items.length);
const cartOf = async (db: D1Database, id: string) => {
  const row = await db
    .prepare("SELECT cart FROM user WHERE id=?")
    .bind(id)
    .first<{ cart: string | null }>();
  return {
    raw: row?.cart ?? null,
    cart: row?.cart ? (JSON.parse(row.cart) as ShoppingCart) : null,
  };
};

/** What can be handed over, and whether the customer has a cart already. */
export async function handoverState(
  db: D1Database,
  staff: string,
  customer: string,
) {
  const [mine, theirs] = await Promise.all([
    cartOf(db, staff),
    cartOf(db, customer),
  ]);
  return {
    items: filled(mine.cart) ? mine.cart!.items!.length : 0,
    busy: !!theirs.cart?.items?.length,
  };
}

/** Moves the cart a colleague prepared into the customer's account. The
 *  customer checks it, agrees to the terms and pays like any other time. */
export async function handOver(
  db: D1Database,
  staff: string,
  customer: string,
  locale: "sk" | "en",
  now = Date.now(),
): Promise<"done" | "empty" | "busy"> {
  const { raw, cart } = await cartOf(db, staff);
  if (
    staff === customer ||
    !filled(cart) ||
    cart!.items!.some((item) => item.pendingUploads?.length)
  )
    return "empty";
  const [given] = await db.batch([
    // An empty cart of theirs may go, one with products never.
    db
      .prepare(
        `UPDATE user SET cart=json_set(?1,'$.saved',?2,'$.locale',?3)
        WHERE id=?4 AND coalesce(json_array_length(cart,'$.items'),0)=0
          AND EXISTS(SELECT 1 FROM user s WHERE s.id=?5 AND json(s.cart)=json(?1))`,
      )
      .bind(raw, new Date(now).toISOString(), locale, customer, staff),
    db
      .prepare("UPDATE user SET cart=NULL WHERE id=? AND changes()=1")
      .bind(staff),
  ]);
  return given.meta.changes === 1 ? "done" : "busy";
}
