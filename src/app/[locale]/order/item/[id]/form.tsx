"use client";

import { Button, Container, Flex, Heading, Text } from "@radix-ui/themes";
import BottomBar from "@/components/bottomBar";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useState } from "react";
import useCart from "@/hooks/useCart/useCart";
import {
  saveCartItemConfigurationAction,
  saveCartItemSizeAction,
  savePiecesAction,
  switchProductAction,
} from "@/hooks/useCart/actions";
import type { EditorView, PrintOptions } from "@/hooks/useCart/editor";
import { getPathname, Link } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import FilesSkeleton from "./files/skeleton";
import Configuration from "./configuration";
import Quantity from "./quantity";
import MixSizes from "./mixSizes";

const Files = dynamic(() => import("./files/files"), {
  ssr: false,
  loading: () => <FilesSkeleton />,
});

interface Props {
  authenticated: boolean;
  initial: EditorView;
  products: PrintOptions[];
}

export default function Form({ authenticated, initial, products }: Props) {
  const t = useTranslations("OrderItem");
  const order = useTranslations("Order");
  const locale = useLocale() as Locales;
  const format = useFormatter();
  const { view, save, sync, saving, failed } = useCart(initial);
  const { item, cents, error } = view;
  const { id, productId, files } = item;
  const product = products.find((entry) => entry.id === productId)!;
  const perPhoto = product.files.piecePerFile !== false;
  const otherSizes = product.size.options.filter(
    ({ dimensions }) => dimensions.join() !== item.size?.dimensions.join(),
  );
  const [batch, setBatch] = useState(files.pieces ?? 1);
  const [switched, setSwitched] = useState(false);
  const busy = saving || item.pendingUploads.length > 0;
  const count = perPhoto
    ? files.items.reduce(
        (sum, photo) => sum + (photo.pieces ?? files.pieces ?? 1),
        0,
      )
    : (files.pieces ?? 1);
  const bag = getPathname({
    locale,
    href: { pathname: "/order", query: { bag: 1 } },
  });
  const redirect = getPathname({
    locale,
    href: {
      pathname: "/order/item/[id]",
      params: { id },
      query: { productId },
    },
  });

  return (
    <Container className="w-full" mt="4">
      <Flex justify="between" align="center" mb="5">
        <Heading as="h1" size="7">
          {order("title")}
        </Heading>
        <Button asChild variant="ghost" disabled={saving}>
          <a href={bag}>{t("bag")}</a>
        </Button>
      </Flex>
      <Flex direction={{ initial: "column", md: "row" }} gap="6">
        <Flex direction="column" gap="4" className="min-w-0 flex-1">
          <Files
            view={view}
            sync={sync}
            perPhoto={perPhoto}
            limit={product.files.max}
            sizes={product.size.options}
            isAuthenticated={authenticated}
            save={save}
          >
            {perPhoto &&
              item.size &&
              files.items.length > 0 &&
              otherSizes.length > 0 && (
                <MixSizes
                  view={view}
                  sizes={otherSizes}
                  bag={bag}
                  disabled={busy || !!error || failed}
                />
              )}
          </Files>
          {failed && (
            <Text role="alert" color="red">
              {t("saveFailed")}{" "}
              <a className="underline" href={redirect}>
                {t("reload")}
              </a>
            </Text>
          )}
        </Flex>

        {files.items.length > 0 && (
          <Flex direction="column" gap="4" className="w-full md:w-80 lg:w-96">
            {products.length === 1 ? (
              <Heading as="h2" size="5">
                {product.name[locale]}
              </Heading>
            ) : (
              <label className="flex flex-col gap-2 font-medium">
                {t("product")}
                <select
                  className="bg-panel-solid border border-gray-7 rounded-2 p-2"
                  value={productId}
                  disabled={busy}
                  onChange={async (event) => {
                    if (
                      await save(
                        switchProductAction(id, productId, event.target.value),
                      )
                    )
                      setSwitched(true);
                  }}
                >
                  {products.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name[locale]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {switched && (
              <Text role="status" size="2">
                {t("checkOptions")}
              </Text>
            )}
            <Configuration
              key={productId}
              product={product}
              size={item.size}
              onSizeChange={(size) =>
                save(saveCartItemSizeAction(id, productId, size))
              }
              values={item.configuration}
              onChange={(value) =>
                save(saveCartItemConfigurationAction(id, productId, value))
              }
            />
            {perPhoto ? (
              files.items.length > 1 && (
                <Flex direction="column" gap="2">
                  <Text weight="medium">{t("batch")}</Text>
                  <Flex gap="3" align="center" wrap="wrap">
                    <Quantity
                      label={t("batch")}
                      value={batch}
                      onChange={setBatch}
                    />
                    <Button
                      variant="soft"
                      disabled={
                        busy ||
                        files.items.every(
                          (photo) => (photo.pieces ?? files.pieces) === batch,
                        )
                      }
                      onClick={() =>
                        save(savePiecesAction(id, productId, batch))
                      }
                    >
                      {t("applyAll")}
                    </Button>
                  </Flex>
                </Flex>
              )
            ) : (
              <Flex direction="column" gap="2">
                <Text weight="medium">{t("sets")}</Text>
                <Quantity
                  label={t("sets")}
                  value={files.pieces ?? 1}
                  onChange={(pieces) =>
                    save(savePiecesAction(id, productId, pieces))
                  }
                />
              </Flex>
            )}
            {!authenticated && !busy && (
              <Link
                className="text-blue-11 underline"
                href={{ pathname: "/auth", query: { redirect } }}
              >
                {t("save")}
              </Link>
            )}
          </Flex>
        )}
      </Flex>

      {files.items.length > 0 && (
        <BottomBar gap="2" className="z-10">
          <Flex direction="column" aria-live="polite">
            <Text size="2">
              {t(perPhoto ? "printCount" : "setCount", { count })}
            </Text>
            {error ? (
              <Text color="red" size="2">
                {error === "photos"
                  ? files.items.length < (product.files.min ?? 1)
                    ? t("minPhotos", { count: product.files.min ?? 1 })
                    : t("maxPhotos", { count: product.files.max ?? 0 })
                  : t(`errors.${error}`)}
              </Text>
            ) : (
              <Text size="5" weight="bold">
                {format.number(cents! / 100, {
                  style: "currency",
                  currency: "EUR",
                })}
              </Text>
            )}
          </Flex>
          <Button
            size="3"
            disabled={busy || !!error || failed}
            onClick={() => window.location.assign(bag)}
          >
            {t("continue")}
          </Button>
        </BottomBar>
      )}
    </Container>
  );
}
