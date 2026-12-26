import { ArrowUturnLeftIcon } from "@heroicons/react/24/solid";
import { Button, Container, Flex, Heading } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { Link } from "@/i18n/routing";
import getDb from "@/db";
import { products } from "@/db/schema";
import { productSchema } from "@/db/validation";
import ProductForm from "./form";
import { Locales } from "@/i18n/locales";

const ProductEditPage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}) => {
  const locale = await getLocale();
  const session = await auth();
  if (session?.user.role !== "admin") {
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/products`)}`);
  }

  const t = await getTranslations("Products");

  const { id } = await params;
  const product =
    id === "new"
      ? null
      : await getDb().query.products.findFirst({ where: eq(products.id, id) });

  if (id !== "new" && !product) notFound();

  const value = JSON.stringify(
    product
      ? {
          ...product,
          materialRules: undefined,
          image: product.image ?? undefined,
          id: undefined,
          created: undefined,
          updated: undefined,
        }
      : {},
    null,
    2,
  );

  return (
    <Container className="w-full max-w-3xl" mt="4">
      <Flex direction="column" gap="4" mt="4">
        <Flex
          direction="row"
          justify="between"
          align="center"
          gap="4"
          wrap="wrap"
        >
          <Heading as="h1" size="7">
            {product?.name?.[locale as Locales] || t("title")}
          </Heading>

          <Button asChild color="gray" variant="ghost" size="2">
            <Link href="/products" className="flex items-center gap-1.5">
              <ArrowUturnLeftIcon className="size-4" />
              {t("back")}
            </Link>
          </Button>
        </Flex>

        <ProductForm
          id={id}
          key={id}
          value={value}
          rules={product?.materialRules ?? []}
          updated={product?.updated}
          schema={JSON.parse(JSON.stringify(productSchema.toJSONSchema()))}
        />
      </Flex>
    </Container>
  );
};

export default ProductEditPage;
