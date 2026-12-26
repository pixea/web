import { PencilSquareIcon, PhotoIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Flex, Text, Heading } from "@radix-ui/themes";
import type { Product } from "@/db/schema";
import type { ShoppingCartItem } from "@/db/validation";
import type { Quote } from "@/utils/pricing";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/routing";
import { options } from "@/shop/orders";
import Remove from "./remove";

type Line = {
  item: ShoppingCartItem;
  product?: Product;
  quote: Quote;
};

export default async function OrderItems({ lines }: { lines: Line[] }) {
  const t = await getTranslations("OrderItem");
  const locale = (await getLocale()) as Locales;
  const format = await getFormatter();

  return lines.map(({ item, product, quote }) => {
    const photos = item.files?.items ?? [];
    const rows = photos.map((photo) => (
      <li key={photo.id} className="flex items-center gap-3 sm:gap-4">
        {photo.hasThumbnail ? (
          <Image
            unoptimized
            src={`/api/s3/thumbnail/${photo.s3Key}`}
            width={96}
            height={96}
            alt=""
            className="size-16 shrink-0 rounded-lg bg-gray-3 object-cover sm:size-20"
          />
        ) : (
          <div className="grid size-16 shrink-0 place-items-center rounded-lg bg-gray-3 text-gray-11 sm:size-20">
            <PhotoIcon className="size-6" />
          </div>
        )}
        <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
          {photo.name}
        </span>
        {product?.files.piecePerFile !== false && (
          <span className="shrink-0 text-sm font-medium tabular-nums">
            {t("copyCount", { count: photo.pieces ?? item.files?.pieces ?? 1 })}
          </span>
        )}
      </li>
    ));
    const dimensions = quote.ok
      ? quote.item.size.dimensions
      : item.size?.dimensions;
    return (
      <section
        key={item.id}
        className="border-b border-gray-5 pb-5 [overflow-wrap:anywhere]"
      >
        <Flex justify="between" gap="3" align="start" mb="4">
          <Flex direction="column" gap="1">
            <Heading as="h2" size="5">
              {product?.name[locale] ?? t("errors.product")}
            </Heading>
            <Text size="2" color="gray">
              {dimensions &&
                dimensions.map((n) => format.number(n / 10)).join(" × ") +
                  " cm"}
              {quote.ok &&
                " · " +
                  t(quote.perPhoto ? "printCount" : "setCount", {
                    count: quote.quantity,
                  })}
            </Text>
            {product &&
              quote.ok &&
              options(product, quote.item, locale).map((option, i) => (
                <Text
                  key={i}
                  size="2"
                  color="gray"
                  className="break-words [overflow-wrap:anywhere]"
                >
                  {option}
                </Text>
              ))}
            {product && !quote.ok && (
              <Text color="red" size="2">
                {t(`errors.${quote.error}`)}
              </Text>
            )}
          </Flex>
          {quote.ok && (
            <Text size="5" weight="bold" className="shrink-0 tabular-nums">
              {format.number(quote.cents / 100, {
                style: "currency",
                currency: "EUR",
              })}
            </Text>
          )}
        </Flex>
        <ul className="grid gap-3">{rows.slice(0, 4)}</ul>
        {rows.length > 4 && (
          <details>
            <summary className="cursor-pointer py-3 text-sm text-blue-11">
              {t("showMore", { count: rows.length - 4 })}
            </summary>
            <ul className="grid gap-3">{rows.slice(4)}</ul>
          </details>
        )}
        <Flex gap="4" mt="4" align="center" wrap="wrap">
          {product && (
            <Link
              href={{ pathname: "/order/item/[id]", params: { id: item.id! } }}
              className="flex items-center gap-2 min-h-10 text-blue-11 font-medium hover:underline"
            >
              <PencilSquareIcon className="size-5" />
              {t("edit")}
            </Link>
          )}
          <Remove id={item.id!} count={photos.length} />
        </Flex>
      </section>
    );
  });
}
