import { can } from "@/lib/acl";
import StaffHeading from "../../orders/heading";
import { Badge, Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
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

  return (
    <Container className="w-full" mt="5">
      <StaffHeading
        title={product?.name?.[locale as Locales] || t("new")}
        back={{ href: "/products", label: t("title") }}
      >
        {product && (
          <Badge
            highContrast
            size="2"
            color={product.status === "active" ? "green" : "gray"}
          >
            {t(product.status)}
          </Badge>
        )}
      </StaffHeading>

      <ProductForm
        enableDrafts={Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY)}
        id={id}
        key={id}
        value={value}
        rules={product?.materialRules ?? []}
        updated={product?.updated}
        schema={JSON.parse(JSON.stringify(productSchema.toJSONSchema()))}
      />
    </Container>
  );
};

export default ProductEditPage;
