import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { money, quote } from "@/shop/pricing";
import { printDimensions } from "@/shop/labels";
import { catalog, customer } from "@/shop/bag";
import { sharedGallery, publicBrand } from "@/studios/server";
import type { Locales } from "@/i18n/locales";
import GalleryView from "./view";
import { printSelection } from "../actions";

export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function Gallery({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const entry = await sharedGallery(token);
  if (!entry) notFound();
  const { gallery, studio } = entry;
  const locale = (await getLocale()) as Locales;
  // Photo delivery remains available through a catalog or pricing outage.
  const offers = await printOffers(gallery.photos, entry.percent, locale).catch(
    () => {
      console.warn("Gallery print offers unavailable");
      return [];
    },
  );
  return (
    <GalleryView
      key={gallery.id + "-" + gallery.revision}
      locale={locale}
      studio={studio ? publicBrand(studio) : null}
      title={gallery.title}
      token={gallery.token}
      revision={gallery.revision}
      coverId={gallery.coverId}
      photos={gallery.photos.map(({ id, name, size, hasThumbnail }) => ({
        id,
        name,
        size,
        hasThumbnail,
      }))}
      products={offers}
      print={printSelection.bind(null, token, gallery.revision)}
    />
  );
}

async function printOffers(
  photos: import("@/db/validation").Photo[],
  percent: number,
  locale: Locales,
) {
  const [products, { reduction }] = await Promise.all([catalog(), customer()]);
  return products.map((p) => {
    const single = quote(
      p,
      {
        productId: p.id,
        files: { items: photos.slice(0, 1), pieces: 1 },
        configuration: [],
      },
      reduction,
      percent,
    );
    return {
      id: p.id,
      name: p.name[locale],
      percent: single.ready ? (single.galleryOffer?.percent ?? 0) : percent,
      example: single.ready
        ? {
            dimensions: printDimensions(single.item.size?.dimensions, locale),
            price: money(single.price, locale),
            before: single.galleryOffer
              ? money(single.price + single.galleryOffer.saved, locale)
              : null,
          }
        : null,
    };
  });
}
