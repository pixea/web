"use server";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { guestCartId } from "@/db/cart";
import type { SelectionInput } from "@/studios/selections";
import { sendSelection as send } from "@/studios/send";
import { site } from "@/studios/server";
import { redirect } from "next/navigation";
import { printSelection as addSelection } from "@/studios/print";

export async function printSelection(
  id: string,
  revision: number,
  only: string | null,
  productId: string,
  updated: string,
) {
  const result = await addSelection(
    id,
    revision,
    only,
    productId,
    updated,
    (await getLocale()) as Locales,
    async () => {
      if (!(await guestCartId())) {
        (await cookies()).set("cartId", crypto.randomUUID(), {
          path: "/",
          httpOnly: true,
          secure: (await site()).protocol === "https://",
          sameSite: "lax",
          maxAge: 31 * 86400,
        });
      }
    },
  );
  if (result) redirect(result.url);
}

export async function sendSelection(id: string, input: SelectionInput) {
  return send(id, input);
}
