import { Container } from "@radix-ui/themes";
import { can } from "@/lib/acl";
import { getLocale, getTranslations } from "next-intl/server";
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { products } from "@/db/schema";
import { productSchema } from "@/db/validation";
import { productHistory } from "@/shop/products/versions";
import { productSales } from "@/shop/products/order";
import { readPreferences } from "@/shop/settings/preferences";
import ProductForm from "./form";
import { Locales } from "@/i18n/locales";

const ProductEditPage = async ({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) => {
  const locale = await getLocale();
  const session = await auth();
  if (!can(session?.user, "backOffice")) {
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
          position: undefined,
        }
      : {
          status: "draft",
          name: { sk: "", en: "" },
          slug: { sk: "", en: "" },
          description: { sk: "", en: "" },
          files: { piecePerFile: true },
          size: { options: [{ dimensions: [0, 0] }] },
          configuration: [],
          pricing: { formula: "" },
        },
    null,
    2,
  );

  const db = getDb().$client;
  const [sales, { margin }, versions] = await Promise.all([
    productSales(db),
    readPreferences(db),
    product ? productHistory(db, product) : [],
  ]);

  return (
    <Container className="w-full" mt="5">
      <ProductForm
        enableDrafts={Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY)}
        id={id}
        title={product?.name?.[locale as Locales] || t("new")}
        visible={product ? product.status === "active" : undefined}
        slug={product?.slug?.[locale as Locales]}
        start={(await searchParams).tab}
        sales={sales[id]}
        limits={margin}
        key={id}
        value={value}
        rules={product?.materialRules ?? []}
        updated={product?.updated}
        versions={versions}
        schema={JSON.parse(JSON.stringify(productSchema.toJSONSchema()))}
      />
    </Container>
  );
};

export default ProductEditPage;
