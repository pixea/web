import Image from "next/image";
import type { Locales } from "@/i18n/locales";
import { labels, quantityLabel, printDimensions } from "./labels";
import type { PublicQuote } from "./pricing";
import { money } from "./money";

export function GallerySaving({
  line,
  locale,
}: {
  line: PublicQuote;
  locale: Locales;
}) {
  const offer = line.galleryOffer;
  if (!offer) return null;
  return (
    <p className="text-sm font-medium text-blue-11">
      {labels[locale].galleryDiscount} {offer.percent}% · −
      {money(offer.saved, locale)}
    </p>
  );
}

export function LineSummary({
  locale,
  line,
  source,
}: {
  locale: Locales;
  line: PublicQuote;
  source: string;
}) {
  const photos = line.item.files.items;
  return (
    <section className="space-y-2 border-b border-gray-6 pb-3">
      <div className="shop-row">
        <strong>
          {line.name[locale]} ·{" "}
          {printDimensions(line.item.size?.dimensions, locale)}
        </strong>
        <b>{money(line.price, locale)}</b>
      </div>
      <GallerySaving line={line} locale={locale} />
      <p>
        {quantityLabel(locale, photos.length, line.totalPieces, line.composite)}
      </p>
      {line.options.map(
        (o) =>
          o.value[locale] && (
            <p key={o.name[locale]}>
              {o.name[locale]} · {o.value[locale]}
            </p>
          ),
      )}
      <div className="flex flex-wrap gap-2">
        {photos.map((photo) => {
          const url = "/api/photos/" + photo.id + "?" + source;
          return (
            <a
              key={photo.id}
              href={url + "&full"}
              target="_blank"
              rel="noreferrer"
              className="relative"
            >
              <Image
                unoptimized
                width={82}
                height={72}
                src={url}
                alt={photo.name}
                title={photo.name}
                className="rounded-md object-contain h-[72px] bg-gray-3"
              />
              {!line.composite && (
                <b className="absolute bottom-1 right-1 rounded px-1 text-white bg-black/70">
                  × {photo.pieces}
                </b>
              )}
            </a>
          );
        })}
      </div>
    </section>
  );
}
