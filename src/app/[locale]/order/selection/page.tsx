import { Link } from "@/i18n/routing";
import { Button, Flex, Heading, Container } from "@radix-ui/themes";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
import ProductList from "@/components/product-list";
import { getTranslations } from "next-intl/server";
import { getCatalog } from "@/lib/catalog";

const OrderItemSelectionPage = async () => {
  const t = await getTranslations("OrderItemSelection");

  const products = await getCatalog();
  const item = await getTranslations("OrderItem");

  return (
    <Container className="w-full" mt="4">
      <Flex
        direction="row"
        justify="between"
        align="center"
        gap="4"
        wrap="wrap"
        mb="5"
      >
        <Heading as="h1" size="7">
          {t("title")}
        </Heading>

        <Button asChild color="gray" variant="ghost">
          <Link
            href={{ pathname: "/order", query: { bag: 1 } }}
            className="flex items-center"
          >
            <ArrowUturnLeftIcon className="size-4" />
            {t("back")}
          </Link>
        </Button>
      </Flex>

      {!products.length && (
        <p className="mt-4">
          {item("unavailable")}{" "}
          <Link href="/contact" className="underline">
            {item("contact")}
          </Link>
        </p>
      )}
      <ProductList products={products} select />
    </Container>
  );
};

export default OrderItemSelectionPage;
