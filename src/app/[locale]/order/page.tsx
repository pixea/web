import { Link } from "@/i18n/routing";
import { Button, Flex, Heading, Text, Container } from "@radix-ui/themes";
import OrderItems from "./items";
import { PlusIcon } from "@heroicons/react/24/solid";
import { getTranslations } from "next-intl/server";
import { getCurrentCartContentAction } from "@/hooks/useCart/actions";
import { getCatalog } from "@/lib/catalog";
import { inArray } from "drizzle-orm";
import getDb from "@/db";
import { products as productsSchema } from "@/db/schema";

export default async function OrderPage() {
  const t = await getTranslations("Order");
  const cart = await getCurrentCartContentAction();
  const catalog = await getCatalog();
  const help = await getTranslations("OrderItem");

  const relevantProductIds = cart.content?.items
    ?.map((item) => item.productId)
    ?.filter((id) => typeof id === "string");

  const products = relevantProductIds?.length
    ? await getDb()
        .select()
        .from(productsSchema)
        .where(inArray(productsSchema.id, relevantProductIds))
    : [];

  return (
    <Container className="w-full" mt="6">
      <Flex
        direction="row"
        justify="between"
        align="center"
        gap="4"
        wrap="wrap"
      >
        <Heading as="h1" size="8">
          {t("title")}
        </Heading>

        {catalog.length > 0 && (
          <Button asChild color="blue" variant="solid" size="3">
            <Link href="/order/selection" className="flex items-center gap-1.5">
              <PlusIcon className="size-4" />
              {t("add")} <Text className="hidden xs:block">{t("item")}</Text>
            </Link>
          </Button>
        )}
      </Flex>

      <Flex direction="column" gap="6" align="center" width="full" mt="6">
        {catalog.length > 0 || cart.content.items?.length ? (
          <OrderItems cart={cart.content} products={products} />
        ) : null}
        {!catalog.length && (
          <p>
            {help("unavailable")}{" "}
            <Link href="/contact" className="underline">
              {help("contact")}
            </Link>
          </p>
        )}
      </Flex>
    </Container>
  );
}
