import { getLocale, getTranslations } from "next-intl/server";
import { LinePrice } from "@/components/shop/line-price";
import type { Line } from "@/shop/model";
import { OrderLine } from "@/components/shop/order-line";
import { sizeLabel, toSize } from "@/components/shop/print";
import type { Product } from "@/db/schema";
import type { ShoppingCart, ShoppingCartItem } from "@/db/validation";
import { numbersOf, planned } from "@/shop/request";
import { resolveOptions } from "@/utils/pricing";
import type { ReviewItem } from "./review";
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
      (line) =>
        line.item.id === item.id &&
        (line.customerPercent || line.galleryPercent),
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
              percent={agreement?.customerPercent ?? agreement?.galleryPercent}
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

/** The same items for the print step, where they can still be changed. */
export async function reviewItems(
  cart: ShoppingCart,
  lines: OrderItem[],
  priced?: Line[],
): Promise<ReviewItem[]> {
  const t = await getTranslations("OrderItem");
  const instructions = await getTranslations("Instructions");
  const check = await getTranslations("PhotoCheck");
  const locale = (await getLocale()) as Locales;
  return lines.map(({ item, product, quote }) => {
    const files = item.files?.items ?? [];
    const perPhoto = product?.files.piecePerFile !== false;
    const resolved = product && resolveOptions(product, item);
    const size = quote.ok ? quote.item.size.dimensions : item.size?.dimensions;
    const line = priced?.find((entry) => entry.item.id === item.id);
    const counts = perPhoto
      ? files.map((file) => file.pieces ?? item.files?.pieces ?? 1)
      : [item.files?.pieces ?? 1];
    const soft =
      perPhoto && size
        ? files.filter((file) => photoFit(file.metadata, size)?.soft).length
        : 0;
    const unchecked = !!item.needsConfirmation && !planned(cart, item.id);
    return {
      id: item.id!,
      productId: product?.id,
      name: product?.name[locale] ?? t("errors.product"),
      numbers: numbersOf(
        cart.request,
        files.map((file) => file.id),
      ),
      photos: files.map((file) => ({
        id: file.id,
        src: file.hasThumbnail ? "/api/s3/thumbnail/" + file.s3Key : undefined,
        type: file.name.split(".").pop()?.toUpperCase(),
        width: file.metadata?.width as number | undefined,
        height: file.metadata?.height as number | undefined,
        crop: file.crop,
      })),
      size,
      sizes: product?.size.options.map(({ dimensions }) => dimensions) ?? [],
      options:
        product?.configuration.flatMap((option) =>
          option.type === "radio-card"
            ? {
                id: option.id,
                name: option.name[locale],
                required: !!option.required,
                value:
                  resolved?.configuration.find(({ id }) => id === option.id)
                    ?.value ?? "",
                choices: option.options.map(({ id, name }) => ({
                  id,
                  name: name[locale],
                })),
              }
            : [],
        ) ?? [],
      details: [
        ...(product && quote.ok ? options(product, quote.item, locale) : []),
        quote.ok
          ? t(quote.perPhoto ? "printCount" : "setCount", {
              count: quote.quantity,
            })
          : "",
        item.comment ? instructions("note") + " · " + item.comment : "",
      ].filter(Boolean),
      perPhoto,
      copies: counts.every((n) => n === counts[0]) ? counts[0] : undefined,
      price: quote.ok && (
        <LinePrice
          locale={locale}
          cents={
            line?.customerPercent || line?.galleryPercent
              ? line.cents
              : quote.cents
          }
          before={quote.cents}
          percent={line?.customerPercent ?? line?.galleryPercent}
        />
      ),
      error:
        product && !quote.ok
          ? t(`errors.${quote.error}`)
          : unchecked
            ? instructions("review")
            : undefined,
      note: soft ? check("softPhotos", { count: soft }) : undefined,
      unchecked,
    };
  });
}
