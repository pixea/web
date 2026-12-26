import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { activeProducts } from "@/hooks/useCart/editor";
import type { Locales } from "@/i18n/locales";
import { originals, sharedGallery, site } from "@/studios/server";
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
  return (
    <View
      key={id + gallery.revision}
      gallery={{
        id,
        title: gallery.title,
        revision: gallery.revision,
        cover: gallery.coverId,
      }}
      studio={{
        name: branded ? null : owner.name,
        accent: owner.accent,
        logo: !branded && !!owner.logo,
      }}
      photos={photos}
      locale={locale}
      products={products.map(({ id, name, files, updated }) => ({
        id,
        name: name[locale],
        min: files.min ?? 1,
        max: files.max,
        updated,
      }))}
    />
  );
}
