import { Link } from "@/i18n/routing";
import { Button, Flex, Heading, Text } from "@radix-ui/themes";
import { PlusIcon } from "@heroicons/react/24/solid";
import { getTranslations, getLocale } from "next-intl/server";
import { readCart, startCart } from "@/db/cart";
import type { Locales } from "@/i18n/locales";
import { activeProducts } from "@/hooks/useCart/editor";
import { quoteItem } from "@/utils/pricing";
import OrderEditor from "./item/[id]/editor";
import OrderItems from "./items";
import { RemovalNotice } from "./remove";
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
  const list = <OrderItems lines={lines} />;
  return (
    <section className="my-4 w-full max-w-5xl sm:my-8">
      <Flex justify="between" align="center" gap="2" wrap="wrap">
        <Heading
          as="h1"
          size={{ initial: "7", sm: "8" }}
          className="tracking-tight"
        >
          {t("title")}
        </Heading>
        {products.length > 0 && (
          <Button
            asChild
            variant="soft"
            size={{ initial: "2", sm: "3" }}
            className="min-h-10"
          >
            <Link href="/order/selection">
              <PlusIcon className="size-4" />
              {t("addItem")}
            </Link>
          </Button>
        )}
      </Flex>
      <Flex direction="column" gap="6" mt="7">
        {!lines.length && <Text>{t("empty")}</Text>}
        {!products.length && (
          <Link className="underline" href="/contact">
            {t("contact")}
          </Link>
        )}
        <RemovalNotice count={lines.length} />
        {lines.length > 0 && lines.every(({ quote }) => quote.ok) ? (
          <Checkout>{list}</Checkout>
        ) : (
          list
        )}
      </Flex>
    </section>
  );
}
