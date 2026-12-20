import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { uuidV4 } from "@/utils/uuid";
import db from "@/db";
import type { ShoppingCart } from "@/db/validation";

export const accountOwner = (id: string) => "user:" + id;
export async function guestOwner(create = false) {
  const jar = await cookies();
  let id = jar.get("cartId")?.value;
  if (!id || !uuidV4.test(id)) {
    if (!create) return null;
    id = crypto.randomUUID();
    jar.set("cartId", id, {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.AUTH_URL?.startsWith("https:"),
      maxAge: 60 * 60 * 24 * 31,
    });
  }
  return "guest:" + createHash("sha256").update(id).digest("hex");
}

export function mergeCarts(
  account: ShoppingCart | null,
  guest: ShoppingCart,
): ShoppingCart {
  const items = [...(account?.items ?? [])];
  for (const item of guest.items ?? []) {
    items.push(
      items.some((x) => x.id === item.id)
        ? { ...item, id: crypto.randomUUID() }
        : item,
    );
  }
  return {
    ...account,
    id: account?.id ?? crypto.randomUUID(),
    saved: new Date().toISOString(),
    items,
  };
}

// Both carts can change during sign-in. Claim only the exact snapshots read,
// deleting the guest copy in the same D1 transaction as the successful merge.
export async function claimGuest(userId: string) {
  const jar = await cookies();
  const id = jar.get("cartId")?.value;
  if (!id || !uuidV4.test(id)) return;
  const DB = db().$client;
  for (let attempt = 0; attempt < 8; attempt++) {
    const guest = await DB.prepare(
      'SELECT content FROM "guest-cart" WHERE id=?',
    )
      .bind(id)
      .first<string>("content");
    if (!guest) return;
    const account = await DB.prepare('SELECT cart FROM "user" WHERE id=?')
      .bind(userId)
      .first<string>("cart");
    const merged = mergeCarts(
      account ? JSON.parse(account) : null,
      JSON.parse(guest),
    );
    const [update] = await DB.batch([
      DB.prepare(
        'UPDATE "user" SET cart=? WHERE id=? AND cart IS ? AND EXISTS (SELECT 1 FROM "guest-cart" WHERE id=? AND content=?)',
      ).bind(JSON.stringify(merged), userId, account, id, guest),
      DB.prepare('DELETE FROM "guest-cart" WHERE id=? AND changes()=1').bind(
        id,
      ),
    ]);
    if (update.meta.changes === 1) {
      jar.delete("cartId");
      return;
    }
  }
  throw new Error("Cart is busy, please retry sign-in");
}
