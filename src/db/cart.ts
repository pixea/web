import { caller } from "@/lib/request-actor";
import { getLocale } from "next-intl/server";
import { cookies } from "next/headers";
import { and, eq, isNull, isNotNull } from "drizzle-orm";
import { openGrant, shareCookie, type Grant } from "./phone";
import { auth } from "@/auth";
import { uuidV4 } from "@/utils/uuid";
import getDb from "@/db";
import { guestCarts, users } from "./schema";
import type { ShoppingCart } from "./validation";

export type ActiveCart = { access?: Grant } & (
  | { content: ShoppingCart; source: "user"; userId: string }
  | { content: ShoppingCart; source: "guest" }
);

export async function guestCartId() {
  if (caller.getStore()) return caller.getStore()?.guest;
  const id = (await cookies()).get("cartId")?.value;
  return id && uuidV4.test(id) ? id : undefined;
}

function allowed(content: ShoppingCart, access: Grant) {
  if (access.resume)
    return access.source === "user" && content.id === access.cart;
  return (
    content.id === access.cart &&
    content.share?.device === access.id &&
    content.share.expires > Date.now()
  );
}

export async function hasSharedCart() {
  return !caller.getStore() && !!(await cookies()).get(shareCookie)?.value;
}

export async function readCart(): Promise<ActiveCart | undefined> {
  const token = caller.getStore()
    ? undefined
    : (await cookies()).get(shareCookie);
  if (token?.value) {
    const access = await openGrant(token.value, "access");
    if (!access) return;
    const { source, account } = access;
    if (access.resume && (await auth())?.user) return;
    const content = await storedCart(source, account, 4, access.resume?.email);
    if (!content || !allowed(content, access)) return;
    return source === "user"
      ? { source, content, access, userId: account }
      : { source, content, access };
  }
  const userId = (await auth())?.user?.id;
  const account = userId ?? (await guestCartId());
  if (!account) return;
  const content = await storedCart(userId ? "user" : "guest", account);
  if (content)
    return userId
      ? { content, source: "user", userId }
      : { content, source: "guest" };
}

export async function startCart(): Promise<ActiveCart> {
  if (await hasSharedCart()) throw new CartExpired();
  const userId = (await auth())?.user?.id;
  // A reused guest cookie must never recreate a previous photo namespace.
  const content = {
    locale: await getLocale(),
    id: crypto.randomUUID(),
    saved: new Date().toISOString(),
  };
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
  mutate: (
    cart: ShoppingCart,
    undo?: ShoppingCart["undo"],
  ) => Promise<void> | void,
  expectedCartId?: string,
): Promise<ShoppingCart> {
  const active = await readCart();
  if (!active || (expectedCartId && active.content.id !== expectedCartId)) {
    throw new Error("Cart changed or expired");
  }
  const id =
    active.access?.account ??
    (active.source === "user" ? active.userId : await guestCartId());
  if (!id) throw new Error("Missing cart cookie");
  return updateStoredCart(
    active.source,
    id,
    active.content.id,
    (content, undo) => {
      if (active.access && !allowed(content, active.access))
        throw new CartExpired();
      return mutate(content, undo);
    },
    active.access?.resume?.email,
  );
}

export class CartExpired extends Error {}

function owner(id: string, recipient?: string) {
  return and(
    eq(users.id, id),
    recipient
      ? and(eq(users.email, recipient), isNotNull(users.emailVerified))
      : undefined,
  );
}

export async function storedCart(
  source: ActiveCart["source"],
  id: string,
  retries = 4,
  recipient?: string,
): Promise<ShoppingCart | null | undefined> {
  const db = getDb();
  const stored =
    source === "user"
      ? (
          await db
            .select({ cart: users.cart })
            .from(users)
            .where(owner(id, recipient))
            .get()
        )?.cart
      : (
          await db
            .select({ cart: guestCarts.content })
            .from(guestCarts)
            .where(eq(guestCarts.id, id))
            .get()
        )?.cart;
  if (
    stored &&
    Date.parse(stored.saved) <=
      Date.now() - (source === "user" ? 90 : 30) * 86400000
  ) {
    const d1 = db.$client;
    // A returning customer needs a fresh bag. Protect the expired bag's
    // objects through the remaining grace period before freeing its slot.
    const expiry =
      Date.parse(stored.saved) + (source === "user" ? 90 : 30) * 86400000;
    const raw = JSON.stringify(stored);
    const [changed] = await d1.batch([
      d1
        .prepare(
          source === "user"
            ? "UPDATE user SET cart=NULL WHERE id=? AND json(cart)=json(?)"
            : 'DELETE FROM "guest-cart" WHERE id=? AND json(content)=json(?)',
        )
        .bind(id, raw),
      d1
        .prepare(
          `INSERT INTO retentionLog(key,since,state,reason)
          SELECT 'grace:'||value,?,'grace','cart' FROM json_tree(?) WHERE changes()=1 AND key='s3Key' AND type='text' ON CONFLICT(key) DO UPDATE SET since=max(since,excluded.since)`,
        )
        .bind(expiry, raw),
    ]);
    if (!changed.meta.changes) {
      if (!retries) throw new CartExpired("Cart changed while expiring");
      return storedCart(source, id, retries - 1, recipient);
    }
    return;
  }
  return stored;
}

export async function updateStoredCart(
  source: ActiveCart["source"],
  id: string,
  cartId: string,
  mutate: (
    cart: ShoppingCart,
    undo?: ShoppingCart["undo"],
  ) => Promise<void> | void,
  recipient?: string,
): Promise<ShoppingCart> {
  const db = getDb();
  for (let attempt = 0; attempt < 8; attempt++) {
    const previous = await storedCart(source, id, 4, recipient);
    if (!previous || previous.id !== cartId)
      throw new CartExpired("Cart expired");
    const cart = structuredClone(previous);
    delete cart.undo;
    await mutate(cart, previous.undo);
    cart.saved = new Date(
      Math.max(Date.now(), Date.parse(previous.saved) + 1),
    ).toISOString();
    const result =
      source === "user"
        ? await db
            .update(users)
            .set({ cart })
            .where(and(owner(id, recipient), eq(users.cart, previous)))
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
