import { Link } from "@/i18n/routing";
import { Button, Flex, Heading, Grid, Container } from "@radix-ui/themes";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
import ProductPreview from "./product";
import { getLocale, getTranslations } from "next-intl/server";
import { catalog, publicProduct } from "@/shop/bag";
import { labels } from "@/shop/labels";
import type { Locales } from "@/i18n/locales";

const OrderItemSelectionPage = async () => {
  const t = await getTranslations("OrderItemSelection");
  const locale = (await getLocale()) as Locales;
  const products = await catalog();

  return (
    <Container className="w-full" mt="4" mb="6">
      <Flex direction="row" justify="between" align="center" gap="4">
        <Heading size="7">{t("title")}</Heading>

        <Button asChild color="gray" variant="ghost">
          <Link href="/order" className="flex items-center">
            <ArrowUturnLeftIcon className="size-4" />
            {t("back")}
          </Link>
        </Button>
      </Flex>

      {!products.length && <p>{labels[locale].unavailable}</p>}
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
        {products.map((product) => (
          <ProductPreview key={product.id} product={publicProduct(product)} />
        ))}
      </Grid>
    </Container>
  );
};

export default OrderItemSelectionPage;
