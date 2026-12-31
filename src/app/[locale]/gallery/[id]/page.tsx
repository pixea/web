import { auth } from "@/auth";
import getDb from "@/db";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { activeProducts } from "@/shop/cart/editor";
import type { Locales } from "@/i18n/locales";
import { originals, sharedGallery, site } from "@/studios/server";
import { deadlineLabel } from "@/studios/deadline";
import View from "./view";

export default async function GalleryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const current = await sharedGallery(id);
  if (!current) notFound();
  const { gallery, owner } = current;
  const branded = gallery.host !== (await site()).root;
  const locale = (await getLocale()) as Locales;
  const [photos, products] = await Promise.all([
    originals(id),
    activeProducts(locale).catch(() => []),
  ]);
  if (!photos.length) notFound();
  const user = (await auth())?.user;
  if (user?.verified && user.id && user.id !== owner.userId && gallery.share) {
    await getDb()
      .$client.prepare(
        `INSERT INTO galleryRecipient(galleryId,userId,invitation,locale)
      SELECT id,?,share,? FROM gallery WHERE id=? AND share=?
      ON CONFLICT(galleryId,userId) DO UPDATE SET
        downloaded=CASE WHEN invitation=excluded.invitation THEN downloaded END,
        invitation=excluded.invitation,locale=excluded.locale
      WHERE invitation<>excluded.invitation OR locale<>excluded.locale`,
      )
      .bind(user.id, locale, id, gallery.share)
      .run();
  }
  return (
    <View
      key={id + gallery.revision}
      gallery={{
        id,
        title: gallery.title,
        revision: gallery.revision,
        cover: gallery.coverId,
        deadline: deadlineLabel(gallery.expiresAt, locale),
      }}
      studio={{
        name: branded ? null : owner.name,
        accent: owner.accent,
        logo: !branded && !!owner.logo,
      }}
      photos={photos}
      locale={locale}
      products={products
        .filter(({ files }) => (files.min ?? 1) <= photos.length)
        .map(({ id, name, files, updated }) => ({
          id,
          name: name[locale],
          min: files.min ?? 1,
          max: files.max,
          updated,
        }))}
    />
  );
}
