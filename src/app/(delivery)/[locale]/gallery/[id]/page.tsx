import { auth } from "@/auth";
import { rememberRecipient } from "@/studios/recipient";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { activeProducts } from "@/shop/cart/editor";
import type { Locales } from "@/i18n/locales";
import { originals, sharedGallery } from "@/studios/server";
import { deadlineLabel } from "@/studios/deadline";
import View from "./view";
import GalleryFrame from "../frame";

export default async function GalleryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const current = await sharedGallery(id);
  if (!current) notFound();
  const { gallery, owner } = current;
  const locale = (await getLocale()) as Locales;
  const [photos, products] = await Promise.all([
    originals(id),
    activeProducts(locale).catch(() => []),
  ]);
  if (!photos.length) notFound();
  const user = (await auth())?.user;
  if (user?.verified && user.id && user.id !== owner.userId && gallery.share) {
    await rememberRecipient(id, user.id, gallery.share, locale);
  }
  return (
    <GalleryFrame
      locale={locale}
      studio={owner}
      delivery={{ id, revision: gallery.revision }}
    >
      <View
        key={id + gallery.revision}
        gallery={{
          id,
          title: gallery.title,
          revision: gallery.revision,
          cover: gallery.coverId,
          deadline: deadlineLabel(gallery.expiresAt, locale),
        }}
        photos={photos}
        download={gallery.allowDownload}
        photographer={owner.name}
        locale={locale}
        products={(gallery.allowPrint ? products : [])
          .filter(({ files }) => (files.min ?? 1) <= photos.length)
          .map(({ id, name, files, updated }) => ({
            id,
            name: name[locale],
            min: files.min ?? 1,
            max: files.max,
            updated,
          }))}
      />
    </GalleryFrame>
  );
}
