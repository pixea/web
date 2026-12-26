import { Button, Container, Flex, Heading, Text } from "@radix-ui/themes";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { editorView, printOptions } from "@/hooks/useCart/editor";
import type { ActiveCart } from "@/db/cart";
import type { Product } from "@/db/schema";
import type { ShoppingCartItem } from "@/db/validation";
import Form from "./form";

export default async function OrderEditor({
  cart,
  products,
  item,
}: {
  cart: ActiveCart;
  products: Product[];
  item: ShoppingCartItem;
}) {
  const product = products.find((entry) => entry.id === item.productId);
  if (!product) {
    const t = await getTranslations("OrderItem");
    const order = await getTranslations("Order");
    return (
      <Container className="w-full" mt="4">
        <Flex direction="column" gap="4">
          <Heading as="h1" size="7">
            {order("title")}
          </Heading>
          <Text>
            {products.length ? t("errors.product") : t("unavailable")}
          </Text>
          <Flex gap="3" wrap="wrap">
            {products.length > 0 && (
              <Button asChild>
                <Link href="/order/selection">{order("addItem")}</Link>
              </Button>
            )}
            {cart.content.items?.length ? (
              <Button asChild variant="soft">
                <Link href={{ pathname: "/order", query: { bag: 1 } }}>
                  {t("bag")}
                </Link>
              </Button>
            ) : null}
            <Button asChild color="gray" variant="soft">
              <Link href="/contact">{t("contact")}</Link>
            </Button>
          </Flex>
        </Flex>
      </Container>
    );
  }
  return (
    <Form
      key={item.id}
      authenticated={cart.source === "user"}
      initial={editorView(cart.content.saved, product, item)}
      products={products.map(printOptions)}
    />
  );
}
