"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { editCart, hasSharedCart, readCart, startCart } from "@/db/cart";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { personalOrder } from "@/shop/orders";
import { repeatExpired } from "@/shop/reorder";
import { photographer } from "./server";

/** Puts the same prints into the cart again. Deleted photos have to be added
 *  anew, everything else is ready to check out. */
export async function repeatOrder(id: string) {
  if (typeof id !== "string" || !(await photographer())) return false;
  const order = await personalOrder(id);
  if (!order || (await hasSharedCart())) return false;
  const gone =
    order.photoExpires !== null &&
    order.photoExpires <= Date.now() &&
    !order.photoHold;
  if (gone) {
    if (!(await repeatExpired(id))) return false;
  } else {
    const bag = (await readCart()) ?? (await startCart());
    if (bag.access || bag.source !== "user") return false;
    await editCart((draft) => {
      for (const { item } of order.snapshot.lines)
        (draft.items ??= []).push({
          id: crypto.randomUUID(),
          productId: item.productId,
          size: item.size,
          configuration: item.configuration,
          comment: item.comment,
          files: {
            pieces: item.files.pieces,
            items: item.files.items.map((file) => ({
              ...file,
              id: crypto.randomUUID(),
            })),
          },
        });
    }, bag.content.id);
  }
  redirect(
    getPathname({ locale: (await getLocale()) as Locales, href: "/order" }),
  );
}
