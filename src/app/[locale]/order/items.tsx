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
      <Flex key={photo.id} align="center" gap="3" py="1">
        {photo.hasThumbnail && (
          <Image
            unoptimized
            src={`/api/s3/thumbnail/${photo.s3Key}`}
            width={48}
            height={48}
            alt=""
            className="rounded-2"
          />
        )}
        <Text size="2" className="min-w-0 flex-1 break-all">
          {photo.name}
        </Text>
        {product?.files.piecePerFile !== false && (
          <Text size="2" weight="medium" className="shrink-0">
            {t("copyCount", { count: photo.pieces ?? item.files?.pieces ?? 1 })}
          </Text>
        )}
      </Flex>
    ));
    const dimensions = quote.ok
      ? quote.item.size.dimensions
      : item.size?.dimensions;
    return (
      <section key={item.id} className="border-b border-gray-6 pb-5">
        <Flex justify="between" gap="3" align="start" mb="3">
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
            <Text size="5" weight="bold" className="shrink-0">
              {format.number(quote.cents / 100, {
                style: "currency",
                currency: "EUR",
              })}
            </Text>
          )}
        </Flex>
        {rows.slice(0, 4)}
        {rows.length > 4 && (
          <details>
            <summary className="cursor-pointer py-2 text-blue-11">
              {t("showMore", { count: rows.length - 4 })}
            </summary>
            {rows.slice(4)}
          </details>
        )}
        <Flex gap="4" mt="4" align="center" wrap="wrap">
          {product && (
            <Link
              href={{ pathname: "/order/item/[id]", params: { id: item.id! } }}
              className="text-blue-11 underline"
            >
              {t("edit")}
            </Link>
          )}
          <Remove id={item.id!} />
        </Flex>
      </section>
    );
  });
}
