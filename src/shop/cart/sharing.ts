"use server";

import { cookies, headers } from "next/headers";
import { eq } from "drizzle-orm";
import getDb from "@/db";
import {
  CartExpired,
  editCart,
  guestCartId,
  readCart,
  updateStoredCart,
} from "@/db/cart";
import {
  accessSeconds,
  inviteSeconds,
  openGrant,
  sealGrant,
  shareCookie,
} from "@/db/phone";
import { products } from "@/db/schema";
import { editorView, shareView } from "./editor";

export async function inviteAction(
  id: string,
  productId: string,
  cartId: string,
  dimensions?: number[],
) {
  const active = await readCart();
  if (
    !active ||
    active.content.id !== cartId ||
    active.access ||
    typeof id !== "string" ||
    !id ||
    id.length > 128
  )
    throw new CartExpired();
  const account =
    active.source === "user" ? active.userId : await guestCartId();
  if (!account) throw new CartExpired();
  const product = await getDb().query.products.findFirst({
    where: eq(products.id, productId),
  });
  if (product?.status !== "active") throw new CartExpired();
  const key = crypto.randomUUID();
  const token = await sealGrant(
    { account, source: active.source, cart: active.content.id, id: key },
    "invite",
  );
  const content = await editCart((cart) => {
    if (shareView(cart)?.joined) throw new CartExpired();
    const items = (cart.items ??= []);
    const current = items.find((line) => line.id === id);
    if (current && current.productId !== productId) throw new CartExpired();
    if (!current) {
      const size = product.size.options.find(
        (size) => size.dimensions.join() === dimensions?.join(),
      );
      items.push({
        id,
        productId,
        size: size && { dimensions: [size.dimensions[0], size.dimensions[1]] },
      });
    }
    cart.share = {
      id: key,
      item: id,
      expires: Date.now() + inviteSeconds * 1000,
    };
  }, active.content.id);
  return {
    token,
    view: await editorView(
      content,
      product,
      content.items!.find((line) => line.id === id)!,
    ),
  };
}

export async function joinAction(token: string) {
  const invite = await openGrant(token, "invite");
  if (!invite) return null;
  const device = crypto.randomUUID();
  const access = await sealGrant({ ...invite, id: device }, "access");
  try {
    const cart = await updateStoredCart(
      invite.source,
      invite.account,
      invite.cart,
      (cart) => {
        const share = cart.share;
        if (
          !share ||
          share.id !== invite.id ||
          share.device ||
          share.expires <= Date.now()
        )
          throw new CartExpired();
        share.device = device;
        share.expires = Date.now() + accessSeconds * 1000;
      },
    );
    const hdr = await headers();
    (await cookies()).set(shareCookie, access, {
      httpOnly: true,
      secure: hdr.get("origin")?.startsWith("https:") ?? true,
      sameSite: "lax",
      path: "/",
      maxAge: accessSeconds,
    });
    const item = cart.items?.find((line) => line.id === cart.share?.item);
    return { item: cart.items?.length === 1 ? item?.id : undefined };
  } catch (error) {
    if (error instanceof CartExpired) return null;
    throw error;
  }
}

export async function endSharingAction(id: string) {
  const active = await readCart();
  if (!active || active.access) throw new CartExpired();
  await editCart((cart) => {
    if (!cart.share || cart.share.id !== id) throw new CartExpired();
    const item = cart.share.item;
    delete cart.share;
    cart.items = cart.items?.filter(
      (line) =>
        line.id !== item ||
        line.files?.items.length ||
        line.pendingUploads?.length,
    );
  }, active.content.id);
}

export async function leaveSharedCartAction() {
  const active = await readCart();
  if (active?.access && !active.access.resume) {
    await editCart((cart) => {
      delete cart.share;
    }, active.content.id).catch((error) => {
      if (!(error instanceof CartExpired)) throw error;
    });
  }
  (await cookies()).delete(shareCookie);
}
