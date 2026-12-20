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

export async function readCart(): Promise<ActiveCart | undefined> {
  const session = await auth();
  const user = session?.user;
  if (user?.id) {
    const cart = (
      await getDb()
        .select({ cart: users.cart })
        .from(users)
        .where(eq(users.id, user.id))
        .get()
    )?.cart;
    if (cart) return { content: cart, source: "user", userId: user.id };
    return;
  }
  const guestId = (await cookies()).get("cartId")?.value;
  const guestCart =
    guestId && uuidV4.test(guestId)
      ? (
          await getDb().query.guestCarts.findFirst({
            where: eq(guestCarts.id, guestId),
          })
        )?.content
      : undefined;

  if (guestCart) return { content: guestCart, source: "guest" };
}

export async function currentCart() {
  return (await readCart()) ?? startCart();
}

export async function startCart(): Promise<ActiveCart> {
  const userId = (await auth())?.user?.id;
  // The proxy creates the guest cookie before rendering order pages.
  const id = userId
    ? crypto.randomUUID()
    : (await cookies()).get("cartId")?.value;
  if (!id || !uuidV4.test(id)) throw new Error("Missing cart cookie");
  const content = {
    id,
    uploadId: crypto.randomUUID(),
    saved: new Date().toISOString(),
  };
  const db = getDb();
  if (userId) {
    await db
      .update(users)
      .set({ cart: content })
      .where(and(eq(users.id, userId), isNull(users.cart)));
  } else {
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
  expectedCartId?: string,
  expectedUploadId?: string,
): Promise<ShoppingCart> {
  const active = await readCart();
  if (!active || (expectedCartId && active.content.id !== expectedCartId)) {
    throw new Error("Cart changed or expired");
  }
  const db = getDb();
  for (let attempt = 0; attempt < 8; attempt++) {
    const previous =
      active.source === "user"
        ? (
            await db
              .select({ cart: users.cart })
              .from(users)
              .where(eq(users.id, active.userId))
              .get()
          )?.cart
        : (
            await db
              .select({ cart: guestCarts.content })
              .from(guestCarts)
              .where(eq(guestCarts.id, active.content.id))
              .get()
          )?.cart;
    if (
      !previous ||
      previous.id !== active.content.id ||
      (expectedUploadId &&
        (previous.uploadId ?? previous.id) !== expectedUploadId)
    )
      throw new Error("Cart expired");
    const cart = structuredClone(previous);
    await mutate(cart);
    cart.saved = new Date(
      Math.max(Date.now(), Date.parse(previous.saved) + 1),
    ).toISOString();
    const result =
      active.source === "user"
        ? await db
            .update(users)
            .set({ cart })
            .where(and(eq(users.id, active.userId), eq(users.cart, previous)))
            .run()
        : await db
            .update(guestCarts)
            .set({ content: cart })
            .where(
              and(
                eq(guestCarts.id, previous.id),
                eq(guestCarts.content, previous),
              ),
            )
            .run();
    if (result.meta.changes === 1) return cart;
  }
  throw new Error("Cart is busy, please retry");
}
