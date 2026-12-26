import { cookies } from "next/headers";
import { and, eq, isNull } from "drizzle-orm";
import { auth } from "@/auth";
import { uuidV4 } from "@/utils/uuid";
import getDb from "@/db";
import { guestCarts, users } from "./schema";
import type { ShoppingCart } from "./validation";

export type ActiveCart =
  | { content: ShoppingCart; source: "user"; userId: string }
  | { content: ShoppingCart; source: "guest" };

export async function guestCartId() {
  const id = (await cookies()).get("cartId")?.value;
  return id && uuidV4.test(id) ? id : undefined;
}

export async function readCart(): Promise<ActiveCart | undefined> {
  const userId = (await auth())?.user?.id;
  if (userId) {
    const user = await getDb().query.users.findFirst({
      columns: { cart: true },
      where: eq(users.id, userId),
    });
    if (user?.cart) return { content: user.cart, source: "user", userId };
    return;
  }
  const id = await guestCartId();
  if (!id) return;
  const guest = await getDb().query.guestCarts.findFirst({
    columns: { content: true },
    where: eq(guestCarts.id, id),
  });
  if (guest) return { content: guest.content, source: "guest" };
}

export async function startCart(): Promise<ActiveCart> {
  const userId = (await auth())?.user?.id;
  // A reused guest cookie must never recreate a previous photo namespace.
  const content = { id: crypto.randomUUID(), saved: new Date().toISOString() };
  const db = getDb();
  if (userId) {
    await db
      .update(users)
      .set({ cart: content })
      .where(and(eq(users.id, userId), isNull(users.cart)));
  } else {
    const id = await guestCartId();
    if (!id) throw new Error("Missing cart cookie");
    await db.insert(guestCarts).values({ id, content }).onConflictDoNothing();
  }
  // Another request may have initialized the cart in the meantime.
  const cart = await readCart();
  if (!cart) throw new Error("Could not start cart");
  return cart;
}

// D1 has no interactive transactions or SELECT FOR UPDATE. Compare the
// complete JSON snapshot in the UPDATE and replay only the local edit on
// contention. Uploads and thumbnail generation stay outside the retry loop.
export async function editCart(
  mutate: (cart: ShoppingCart) => Promise<void> | void,
  expectedCartId?: string
): Promise<ShoppingCart> {
  const active = await readCart();
  if (!active || (expectedCartId && active.content.id !== expectedCartId)) {
    throw new Error("Cart changed or expired");
  }
  const id = active.source === "user" ? active.userId : await guestCartId();
  if (!id) throw new Error("Missing cart cookie");
  return updateStoredCart(active.source, id, active.content.id, mutate);
}

export class CartExpired extends Error {}

export async function updateStoredCart(
  source: ActiveCart["source"],
  id: string,
  cartId: string,
  mutate: (cart: ShoppingCart) => Promise<void> | void
): Promise<ShoppingCart> {
  const db = getDb();
  for (let attempt = 0; attempt < 8; attempt++) {
    const previous =
      source === "user"
        ? (
            await db
              .select({ cart: users.cart })
              .from(users)
              .where(eq(users.id, id))
              .get()
          )?.cart
        : (
            await db
              .select({ cart: guestCarts.content })
              .from(guestCarts)
              .where(eq(guestCarts.id, id))
              .get()
          )?.cart;
    if (!previous || previous.id !== cartId)
      throw new CartExpired("Cart expired");
    const cart = structuredClone(previous);
    await mutate(cart);
    cart.saved = new Date(
      Math.max(Date.now(), Date.parse(previous.saved) + 1)
    ).toISOString();
    const result =
      source === "user"
        ? await db
            .update(users)
            .set({ cart })
            .where(and(eq(users.id, id), eq(users.cart, previous)))
            .run()
        : await db
            .update(guestCarts)
            .set({ content: cart })
            .where(and(eq(guestCarts.id, id), eq(guestCarts.content, previous)))
            .run();
    if (result.meta.changes === 1) return cart;
  }
  throw new Error("Cart is busy, please retry");
}
