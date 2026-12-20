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
  const [products, { reduction }] = await Promise.all([catalog(), customer()]);
  const offers = products.map((p) => {
    const single = quote(
      p,
      {
        productId: p.id,
        files: { items: gallery.photos.slice(0, 1), pieces: 1 },
        configuration: [],
      },
      reduction,
    );
    const example = single.ready
      ? [
          locale === "sk" ? "1 fotografia" : "1 photo",
          printDimensions(single.item.size?.dimensions, locale),
          money(single.price, locale),
        ].join(" · ")
      : null;
    return { id: p.id, name: p.name[locale], example };
  });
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
