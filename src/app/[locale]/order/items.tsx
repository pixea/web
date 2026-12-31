import { getLocale, getTranslations } from "next-intl/server";
import { LinePrice } from "@/components/shop/line-price";
import type { Line } from "@/shop/model";
import { OrderLine } from "@/components/shop/order-line";
import { sizeLabel, toSize } from "@/components/shop/print";
import type { Product } from "@/db/schema";
import type { ShoppingCartItem } from "@/db/validation";
import { photoFit, cropArea } from "@/utils/photo-fit";
import type { Quote } from "@/utils/pricing";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { options } from "@/shop/orders";
import Remove from "./remove";

export type OrderItem = {
  item: ShoppingCartItem;
  product?: Product;
  quote: Quote;
};

export default async function OrderItems({
  lines,
  priced,
}: {
  lines: OrderItem[];
  priced?: Line[];
}) {
  const t = await getTranslations("OrderItem");
  const instructions = await getTranslations("Instructions");
  const locale = (await getLocale()) as Locales;
  const check = await getTranslations("PhotoCheck");

  return lines.map(({ item, product, quote }) => {
    const photos = item.files?.items ?? [];
    const agreement = priced?.find(
      (line) => line.item.id === item.id && line.customerPercent,
    );
    const perPhoto = product?.files.piecePerFile !== false;
    const dimensions = quote.ok
      ? quote.item.size.dimensions
      : item.size?.dimensions;
    const soft =
      perPhoto && dimensions
        ? photos.filter((photo) => photoFit(photo.metadata, dimensions)?.soft)
            .length
        : 0;
    const summary = [
      dimensions && sizeLabel(toSize(dimensions), locale) + " cm",
      quote.ok &&
        t(quote.perPhoto ? "printCount" : "setCount", {
          count: quote.quantity,
        }),
    ].filter(Boolean);
    return (
      <OrderLine
        key={item.id}
        name={product?.name[locale] ?? t("errors.product")}
        details={[
          summary.join(" · "),
          item.comment ? instructions("note") + " · " + item.comment : "",
          ...(product && quote.ok ? options(product, quote.item, locale) : []),
        ].filter(Boolean)}
        error={
          product && !quote.ok
            ? t(`errors.${quote.error}`)
            : item.needsConfirmation
              ? instructions("review")
              : undefined
        }
        note={soft ? check("softPhotos", { count: soft }) : undefined}
        photos={photos.map((photo) => {
          const fit =
            dimensions && photo.crop && photoFit(photo.metadata, dimensions);
          const area = fit && cropArea(fit, photo.crop);
          return {
            id: photo.id,
            name: photo.name,
            crop:
              area && photo.crop
                ? { ...photo.crop, ratio: area.width / area.height }
                : undefined,
            src: area
              ? "/api/s3/download?key=" + encodeURIComponent(photo.s3Key)
              : photo.hasThumbnail
                ? "/api/s3/thumbnail/" + photo.s3Key
                : undefined,
            copies: perPhoto
              ? (photo.pieces ?? item.files?.pieces ?? 1)
              : undefined,
          };
        })}
        price={
          quote.ok ? (
            <LinePrice
              locale={locale}
              cents={agreement?.cents ?? quote.cents}
              before={quote.cents}
              percent={agreement?.customerPercent}
            />
          ) : undefined
        }
        actions={
          <>
            {product && (
              <Link
                href={{
                  pathname: "/order/item/[id]",
                  params: { id: item.id! },
                  query: { bag: 1 },
                }}
                className="text-link"
              >
                {t("edit")}
              </Link>
            )}
            <Remove id={item.id!} count={photos.length} />
          </>
        }
      />
    );
  });
}
