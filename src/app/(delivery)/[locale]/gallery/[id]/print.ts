"use server";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { guestCartId } from "@/db/cart";
import getDb from "@/db";
import { studioAccess } from "@/db/permissions";
import { selectPhotos } from "@/studios/delivery";
import { site, sharedGallery, originals } from "@/studios/server";
import { printSelection as addSelection } from "@/studios/print";

export async function printSelection(
  id: string,
  revision: number,
  only: string | null,
  productId: string,
  updated: string,
  mode: number | "describe",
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
    mode,
  );
  return result?.url;
}

export async function submitSelection(
  id: string,
  revision: number,
  only: string,
) {
  const current = await sharedGallery(id);
  if (
    !current ||
    current.gallery.delivery !== "selection" ||
    current.gallery.selection ||
    current.gallery.revision !== revision ||
    typeof only !== "string"
  )
    return false;
  const selected = selectPhotos(await originals(id), only);
  if (!selected?.length) return false;
  const saved = await getDb()
    .$client.prepare(
      `UPDATE gallery SET selection=?,revision=revision+1
     WHERE id=? AND revision=? AND share=? AND delivery='selection' AND selection IS NULL
     AND expiresAt>? AND EXISTS(SELECT 1 FROM photographer p WHERE p.userId=gallery.photographerId AND ${studioAccess})`,
    )
    .bind(
      JSON.stringify(selected.map((p) => p.id)),
      id,
      revision,
      current.gallery.share,
      Date.now(),
    )
    .run();
  return saved.meta.changes === 1;
}
