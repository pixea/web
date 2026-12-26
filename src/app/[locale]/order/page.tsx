import { Link } from "@/i18n/routing";
import { Button, Flex, Heading, Text, Container } from "@radix-ui/themes";
import { PlusIcon } from "@heroicons/react/24/solid";
import { getTranslations, getLocale } from "next-intl/server";
import { readCart, startCart } from "@/db/cart";
import type { Locales } from "@/i18n/locales";
import { activeProducts } from "@/hooks/useCart/editor";
import { quoteItem } from "@/utils/pricing";
import OrderEditor from "./item/[id]/editor";
import OrderItems from "./items";
import Checkout from "./checkout";

export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ bag?: string }>;
}) {
  const t = await getTranslations("Order");
  const locale = (await getLocale()) as Locales;
  const cart = (await readCart()) ?? (await startCart());
  const items = cart.content.items ?? [];
  const products = await activeProducts(locale);
  const { bag } = await searchParams;

  if (bag !== "1" && items.length <= 1) {
    return (
      <OrderEditor
        cart={cart}
        products={products}
        item={
          items[0] ?? { id: crypto.randomUUID(), productId: products[0]?.id }
        }
      />
    );
  }

  const lines = items.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
    return { item, product, quote: quoteItem(product, item) };
  });
  return (
    <Container className="w-full" mt="4">
      <Flex justify="between" align="center" gap="4" wrap="wrap">
        <Heading as="h1" size="7">
          {t("title")}
        </Heading>
        {products.length > 0 && (
          <Button asChild variant="soft" size="3">
            <Link href="/order/selection">
              <PlusIcon className="size-4" />
              {t("addItem")}
            </Link>
          </Button>
        )}
      </Flex>
      <Flex direction="column" gap="6" mt="6">
        {!lines.length && <Text>{t("empty")}</Text>}
        {!products.length && (
          <Link className="underline" href="/contact">
            {t("contact")}
          </Link>
        )}
        <OrderItems lines={lines} />
        {lines.length > 0 && lines.every(({ quote }) => quote.ok) && (
          <Checkout />
        )}
      </Flex>
    </Container>
  );
}
