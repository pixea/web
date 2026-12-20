"use client";
import { useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import {
  Button,
  Container,
  Flex,
  Heading,
  Select,
  Text,
} from "@radix-ui/themes";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
import {
  AdjustmentsHorizontalIcon,
  CloudArrowUpIcon,
  RectangleStackIcon,
} from "@heroicons/react/24/outline";
import BottomBar from "@/components/bottomBar";
import type { Bag, Offer } from "@/shop/bag";
import type { Choices } from "@/db/validation";
import type { Locales } from "@/i18n/locales";
import { Link, useRouter } from "@/i18n/routing";
import { labels, quantityLabel } from "@/shop/labels";
import { money } from "@/shop/pricing";
import { edit } from "../../actions";
import Configuration from "./configuration";
import Quantity from "./quantity";
import FilesSkeleton from "./files/skeleton";
const Files = dynamic(() => import("./files/files"), {
  ssr: false,
  loading: () => <FilesSkeleton />,
});

export default function Form({
  id,
  initial,
  row,
  products,
  signedIn,
}: {
  id: string;
  initial: Choices;
  row?: Bag[number];
  products: Offer[];
  signedIn: boolean;
}) {
  const t = useTranslations("OrderItem"),
    locale = useLocale() as Locales;
  const shop = labels[locale];
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(false);
  const busy = pending || uploading;
  const item = row?.item ?? draft;
  const product = products.find((p) => p.id === item.productId)!;
  const { files } = item;
  const q = row?.quote;
  function change(next: Choices | null) {
    if (!row) {
      if (next) setDraft(next);
      return;
    }
    setError(false);
    start(async () => {
      try {
        if (await edit(id, row.revision, next)) {
          if (!next) router.replace("/order");
          return;
        }
      } catch {}
      setError(true);
    });
  }
  function copies(n: number, fileId?: string) {
    change({
      ...item,
      files: {
        pieces: fileId ? files.pieces : n,
        items: files.items.map((f) =>
          !fileId || f.id === fileId ? { ...f, pieces: n } : f,
        ),
      },
    });
  }
  function remove(fileId: string) {
    const items = files.items.filter((file) => file.id !== fileId);
    change(items.length ? { ...item, files: { ...files, items } } : null);
  }
  return (
    <Container className="w-full" mt="6" mb="4">
      <Flex
        direction="row"
        justify="between"
        align="center"
        gap="3"
        wrap="wrap"
      >
        <Heading size="8">{product.name[locale]}</Heading>
        <Button asChild color="gray" variant="ghost" disabled={busy}>
          <Link
            href="/order"
            onClick={(e) => {
              if (busy) e.preventDefault();
            }}
          >
            <ArrowUturnLeftIcon className="size-4" />
            {t("back")}
          </Link>
        </Button>
      </Flex>

      <Flex direction={{ initial: "column", md: "row" }} gap="8">
        <Flex direction="column" gap="4" mt="5" className="w-full min-w-0">
          <Heading as="h2" size="5" className="flex items-center gap-2">
            <CloudArrowUpIcon className="size-6" />
            {t("files")}
          </Heading>
          <Files
            productId={product.id}
            signedIn={signedIn}
            itemId={id}
            item={item}
            busy={busy}
            setUploading={setUploading}
            remove={remove}
            setCopies={product.files.piecePerFile ? copies : undefined}
          />
        </Flex>
        <Flex
          asChild
          direction="column"
          gap="9"
          mt="5"
          className="w-full md:w-2/3 min-w-0"
        >
          <fieldset disabled={busy}>
            <Flex direction="column" gap="4">
              <Heading as="h2" size="5" className="flex items-center gap-2">
                <RectangleStackIcon className="size-6" />
                {t("quantity")}
              </Heading>
              <Flex align="center" wrap="wrap" gap="3">
                <Quantity
                  value={files.pieces}
                  title={product.files.piecePerFile ? shop.apply : shop.copies}
                  change={copies}
                />
                <Flex direction="column" gap="1">
                  {product.files.piecePerFile &&
                    (files.items.some(
                      (file) => file.pieces !== files.pieces,
                    ) ? (
                      <Button
                        type="button"
                        className="self-start"
                        size="1"
                        variant="soft"
                        onClick={() => copies(files.pieces)}
                      >
                        {shop.apply}
                      </Button>
                    ) : (
                      <Text color="gray" size="2">
                        {shop.apply}
                      </Text>
                    ))}
                  {q && (
                    <Text size="2" weight="medium" aria-live="polite">
                      {quantityLabel(
                        locale,
                        files.items.length,
                        q.totalPieces,
                        q.composite,
                      )}
                    </Text>
                  )}
                </Flex>
              </Flex>
            </Flex>
            <Flex direction="column" gap="4">
              <Heading as="h2" size="5" className="flex items-center gap-2">
                <AdjustmentsHorizontalIcon className="size-6" />
                {t("configuration")}
              </Heading>
              {row && products.length > 1 && (
                <Flex direction="column" gap="2">
                  <Heading as="h3" size="3">
                    {shop.product}
                  </Heading>
                  <Select.Root
                    value={product.id}
                    onValueChange={(productId) =>
                      change({ ...item, productId })
                    }
                    disabled={busy}
                  >
                    <Select.Trigger aria-label={shop.product} />
                    <Select.Content>
                      {products.map((p) => (
                        <Select.Item key={p.id} value={p.id}>
                          {p.name[locale]}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                </Flex>
              )}
              <Configuration
                key={product.id}
                product={product}
                item={item}
                change={change}
              />
            </Flex>
          </fieldset>
        </Flex>
      </Flex>
      {(error || (q && !q.ready)) && (
        <Text as="p" mt="4" color="red" role="alert">
          {error ? shop.error : shop.notReady}
        </Text>
      )}
      <BottomBar className="z-[5]">
        <Flex direction="column" aria-live="polite">
          <Text weight="medium">{t("total")}</Text>
          <Text size="4" weight="bold">
            {money(q?.price ?? 0, locale)}
          </Text>
        </Flex>
        <Button
          size="3"
          className="font-semibold"
          disabled={busy || !q?.ready}
          loading={pending}
          onClick={() => router.push("/order")}
        >
          {t("continue")}
        </Button>
      </BottomBar>
    </Container>
  );
}
