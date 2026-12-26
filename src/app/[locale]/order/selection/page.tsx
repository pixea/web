import { Link } from "@/i18n/routing";
import { Button, Flex, Heading, Grid, Container } from "@radix-ui/themes";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
import ProductPreview from "./product";
import { getTranslations, getLocale } from "next-intl/server";
import { activeProducts } from "@/hooks/useCart/editor";
import type { Locales } from "@/i18n/locales";

const OrderItemSelectionPage = async () => {
  const t = await getTranslations("OrderItemSelection");

  const products = await activeProducts((await getLocale()) as Locales);
  const item = await getTranslations("OrderItem");

  return (
    <Container className="w-full" mt="4">
      <Flex direction="row" justify="between" align="center" gap="4">
        <Heading size="7">{t("title")}</Heading>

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
      <Grid
        columns={{
          initial: "1",
          xs: "2",
          sm: "3",
          md: "4",
        }}
        gap="4"
        width="full"
        mt="4"
      >
        {products.map(({ id, name, image, description }) => (
          <ProductPreview key={id} product={{ id, name, image, description }} />
        ))}
      </Grid>
    </Container>
  );
};

export default OrderItemSelectionPage;
