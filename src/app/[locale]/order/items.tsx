"use client";
import { useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Link, useRouter, getPathname } from "@/i18n/routing";
import { XMarkIcon } from "@heroicons/react/24/solid";
import {
  Button,
  Card,
  Flex,
  IconButton,
  Separator,
  Text,
  Tooltip,
} from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import BottomBar from "@/components/bottomBar";
import type { Locales } from "@/i18n/locales";
import type { Bag } from "@/shop/bag";
import { labels, quantityLabel, printDimensions } from "@/shop/labels";
import { GallerySaving } from "@/shop/summary";
import { money } from "@/shop/money";
import { edit } from "./actions";
import FilesSkeleton from "./item/[id]/files/skeleton";
const Files = dynamic(() => import("./item/[id]/files/files"), {
  ssr: false,
  loading: () => <FilesSkeleton />,
});

export default function OrderItems({
  rows,
  productId,
  signedIn,
  canSignIn,
}: {
  rows: Bag;
  productId?: string;
  signedIn: boolean;
  canSignIn: boolean;
}) {
  const t = useTranslations("Order");
  const locale = useLocale() as Locales;
  const shop = labels[locale];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const ready = rows.every((row) => row.quote?.ready);
  const subtotal = rows.reduce((sum, row) => sum + (row.quote?.price ?? 0), 0);
  function remove(row: Bag[number]) {
    setError(false);
    start(async () => {
      try {
        if (await edit(row.id, row.revision, null)) {
          setFailed([]);
          return;
        }
      } catch {}
      setError(true);
    });
  }
  return (
    <Flex direction="column" gap="5" mb="2" width="100%">
      {!rows.length &&
        (productId ? (
          <Files
            productId={productId}
            signedIn={signedIn}
            onPartial={setFailed}
          />
        ) : (
          <Text color="gray">{shop.unavailable}</Text>
        ))}
      {!!rows.length && !!failed.length && (
        <Text role="alert" color="red" className="self-start break-all">
          {shop.failed} · {failed.join(", ")}. {shop.retryPhotos}
        </Text>
      )}
      {rows.map(({ id, item, quote }, index) => {
        const photos = item.files.items;
        return (
          <Flex key={id} align="center" gap="4">
            <Card size="2" className="flex-1 min-w-0" asChild>
              <Link href={{ pathname: "/order/item/[id]", params: { id } }}>
                <Flex align="center" justify="between" gap="3">
                  <Flex gap="3" className="min-w-0">
                    <Text size="5">#{index + 1}</Text>
                    <Flex direction="column" gap="2" className="min-w-0">
                      <Text size="3" weight="bold" highContrast>
                        {quote?.name[locale] ?? shop.unavailable}
                      </Text>
                      <Flex gapX="5" gapY="1" wrap="wrap">
                        <Text size="2">
                          <Text color="gray">{t("dimensions")} </Text>
                          {printDimensions(item.size?.dimensions, locale)}
                        </Text>
                        {quote && (
                          <Text size="2">
                            {quantityLabel(
                              locale,
                              photos.length,
                              quote.totalPieces,
                              quote.composite,
                            )}
                          </Text>
                        )}
                      </Flex>
                      <Flex
                        gap="1"
                        align="center"
                        wrap="wrap"
                        data-testid="cart-photos"
                      >
                        {photos.slice(0, 4).map((f) =>
                          f.hasThumbnail ? (
                            <Image
                              key={f.id}
                              unoptimized
                              src={"/api/photos/" + f.id + "?line=" + id}
                              width={44}
                              height={44}
                              alt={f.name}
                              className="size-11 rounded-2 object-cover"
                            />
                          ) : (
                            <Text size="1" className="truncate" key={f.id}>
                              {f.name}
                            </Text>
                          ),
                        )}
                        {photos.length > 4 && (
                          <Text size="2" color="gray">
                            +{photos.length - 4}
                          </Text>
                        )}
                      </Flex>
                      {quote && <GallerySaving line={quote} locale={locale} />}
                      {!quote?.ready && (
                        <Text size="2" color="red">
                          {shop.notReady}
                        </Text>
                      )}
                    </Flex>
                  </Flex>
                  <Separator orientation="vertical" size="4" />
                  <Flex direction="column" className="shrink-0">
                    <Text size="2" color="gray">
                      {t("price")}
                    </Text>
                    <Text size="4" weight="bold">
                      {quote ? money(quote.price, locale) : "—"}
                    </Text>
                  </Flex>
                </Flex>
              </Link>
            </Card>
            <Tooltip content={t("removeItem")}>
              <IconButton
                variant="ghost"
                color="red"
                size="3"
                aria-label={t("removeItem")}
                onClick={() => remove(rows[index])}
                disabled={pending}
              >
                <XMarkIcon className="size-6" />
              </IconButton>
            </Tooltip>
          </Flex>
        );
      })}
      {error && (
        <Text role="alert" color="red">
          {shop.error}
        </Text>
      )}
      {!signedIn && canSignIn && !!rows.length && (
        <Text
          size="2"
          color="blue"
          className="self-center hover:underline"
          asChild
        >
          <Link
            href={{
              pathname: "/auth",
              query: { redirect: getPathname({ locale, href: "/order" }) },
            }}
          >
            {shop.save}
          </Link>
        </Text>
      )}
      {!!rows.length && (
        <BottomBar gap="3" wrap="wrap" className="z-[5]">
          <Flex direction="column">
            <Text weight="medium">{shop.amount}</Text>
            <Text size="4" weight="bold">
              {money(subtotal, locale)}
            </Text>
          </Flex>
          <Button
            size="3"
            disabled={!ready || pending}
            onClick={() =>
              router.push({ pathname: "/order", query: { step: "checkout" } })
            }
          >
            {shop.checkout}
          </Button>
        </BottomBar>
      )}
    </Flex>
  );
}
