import { can } from "@/lib/acl";
import { Link } from "@/i18n/navigation";
import { PlusIcon } from "@heroicons/react/24/solid";
import StaffHeading from "../orders/heading";
import { productImage } from "@/lib/catalog";
import { Button, Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import ProductsTable from "./table";
import getDb from "@/db";
import { products as productsSchema } from "@/db/schema";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";

const ProductsPage = async () => {
  const locale = await getLocale();
  const session = await auth();
  if (!can(session?.user, "backOffice")) {
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/products`)}`);
  }

  const t = await getTranslations("Products");

  const products = await getDb()
    .select({
      id: productsSchema.id,
      name: productsSchema.name,
      status: productsSchema.status,
      description: productsSchema.description,
      image: productsSchema.image,
      created: productsSchema.created,
      updated: productsSchema.updated,
    })
    .from(productsSchema)
    .orderBy(desc(productsSchema.created));

  return (
    <Container className="w-full" mt="5">
      <StaffHeading title={t("title")}>
        <Button asChild color="blue" variant="solid" size="3">
          <Link
            href={{ pathname: "/products/[id]", params: { id: "new" } }}
            className="flex items-center gap-1.5"
          >
            <PlusIcon className="size-4" />
            {t("add")}
          </Link>
        </Button>
      </StaffHeading>
      <ProductsTable
        products={products.map((p) => ({ ...p, image: productImage(p.image) }))}
      />
    </Container>
  );
};

export default ProductsPage;
