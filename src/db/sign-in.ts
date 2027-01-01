import { cookies } from "next/headers";
import type { AdapterSession, AdapterUser } from "next-auth/adapters";
import getDb from "@/db";
import { sessions, users } from "./schema";
import { guestCartId, storedCart } from "./cart";
import type { ShoppingCart } from "./validation";
import { mergeRequests } from "@/shop/request";

export const sessionAge = 30 * 24 * 60 * 60;
/** The language a code was requested in. The callback itself has none. */
export const localeCookie = "email-locale";

/** New accounts start with reminders and offers on. */
export async function createUser(user: AdapterUser) {
  const locale = (await cookies()).get(localeCookie)?.value;
  return (await getDb()
    .insert(users)
    .values({
      ...user,
      role: "customer",
      roles: ["customer"],
      reminderLocale: locale === "en" ? "en" : "sk",
    })
    .returning()
    .get()) as AdapterUser;
}

function combine(
  account: ShoppingCart | null,
  guest: ShoppingCart,
): ShoppingCart {
  const items = [...(guest.items ?? [])];
  const ids = new Set(items.map((item) => item.id));
  const request = account?.request && {
    ...account.request,
    items: [...account.request.items],
  };
  for (const item of account?.items ?? []) {
    if (!ids.has(item.id)) {
      items.push(item);
      continue;
    }
    const id = crypto.randomUUID();
    items.push({ ...item, id });
    if (request)
      request.items = request.items.map((key) => (key === item.id ? id : key));
  }
  const previous = Math.max(
    Date.parse(guest.saved),
    Date.parse(account?.saved ?? guest.saved),
  );
  return {
    ...account,
    ...guest,
    undo: undefined,
    request: mergeRequests(guest.request, request),
    id: account?.id ?? crypto.randomUUID(),
    saved: new Date(Math.max(Date.now(), previous + 1)).toISOString(),
    items,
  };
}

export async function createSession(session: AdapterSession) {
  const db = getDb();
  const id = await guestCartId();
  if (!id) return db.insert(sessions).values(session).returning().get();

  const d1 = db.$client;
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await d1
      .prepare(
        'SELECT g.content, u.cart FROM "guest-cart" g, "user" u WHERE g.id=? AND u.id=?',
      )
      .bind(id, session.userId)
      .first<{ content: string; cart: string | null }>();
    if (
      !row ||
      Date.parse(JSON.parse(row.content).saved) <= Date.now() - 30 * 86400000
    )
      return db.insert(sessions).values(session).returning().get();
    const saved = row.cart && JSON.parse(row.cart);
    if (saved && Date.parse(saved.saved) <= Date.now() - 90 * 86400000) {
      // Release the expired account bag with the same grace as a normal visit.
      await storedCart("user", session.userId);
      continue;
    }
    const merged = combine(saved, JSON.parse(row.content));

    // D1 executes the batch atomically. Each write depends on the one before it.
    const [, , insert] = await d1.batch([
      d1
        .prepare(
          'UPDATE "user" SET cart=? WHERE id=? AND cart IS ? AND EXISTS (SELECT 1 FROM "guest-cart" WHERE id=? AND content=?)',
        )
        .bind(
          JSON.stringify(merged),
          session.userId,
          row.cart,
          id,
          row.content,
        ),
      d1
        .prepare('DELETE FROM "guest-cart" WHERE id=? AND changes()=1')
        .bind(id),
      d1
        .prepare(
          "INSERT INTO session (sessionToken, userId, expires) SELECT ?, ?, ? WHERE changes()=1",
        )
        .bind(session.sessionToken, session.userId, session.expires.getTime()),
    ]);
    if (insert.meta.changes === 1) {
      (await cookies()).delete("cartId");
      return session;
    }
  }
  throw new Error("Cart changed during sign-in");
}
