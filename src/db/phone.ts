import { decode, encode } from "next-auth/jwt";
import { z } from "zod";
import { guestCartId, updateStoredCart, type ActiveCart } from "./cart";
import type { ShoppingCart, ShoppingCartItem } from "./validation";

const lifetime = 600;
const salt = "pixea:add-photos";
const grant = z.object({
  source: z.enum(["user", "guest"]),
  account: z.string().min(1),
  cart: z.string(),
  id: z.string().uuid(),
});

export async function phoneLink(cart: ActiveCart) {
  const secret = process.env.AUTH_SECRET;
  const account = cart.source === "guest" ? await guestCartId() : cart.userId;
  if (!secret || !account) throw new Error("Cannot pair phone");
  const id = crypto.randomUUID();
  const expires = Date.now() + lifetime * 1000;
  const token = await encode({
    secret,
    salt,
    maxAge: lifetime,
    token: { source: cart.source, account, cart: cart.content.id, id },
  });
  return { token, session: { id, expires, files: {} } };
}

type Session = NonNullable<ShoppingCartItem["phone"]>;
export class PairingEnded extends Error {}

export async function authorizePhone(request: Request) {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (\S+)$/)?.[1];
  const device = request.headers.get("x-device");
  const secret = process.env.AUTH_SECRET;
  if (!token || !device || !z.uuid().safeParse(device).success || !secret)
    throw new PairingEnded();
  const decoded = grant.safeParse(
    await decode({ token, salt, secret }).catch(() => null),
  );
  if (!decoded.success) throw new PairingEnded();
  const { source, account, cart, id } = decoded.data;
  return async function change(
    action: (
      session: Session,
      item: ShoppingCartItem,
      active: ActiveCart,
    ) => void | Promise<void>,
  ) {
    await updateStoredCart(
      source,
      account,
      cart,
      async (content: ShoppingCart) => {
        const item = content.items?.find((line) => line.phone?.id === id);
        const session = item?.phone;
        if (
          !session ||
          !item ||
          session.expires <= Date.now() ||
          (session.device && session.device !== device)
        )
          throw new PairingEnded();
        if (request.method === "POST") session.device = device;
        if (!session.device) throw new PairingEnded();
        await action(
          session,
          item,
          source === "user"
            ? { source, userId: account, content }
            : { source, content },
        );
      },
    );
  };
}
