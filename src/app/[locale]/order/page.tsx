import { Container } from "@radix-ui/themes";
import { inArray } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { Steps } from "@/components/shop/steps";
import getDb from "@/db";
import { products as productsSchema } from "@/db/schema";
import { getCurrentCartContentAction } from "@/hooks/useCart/actions";
import { getCatalog } from "@/lib/catalog";
import OrderItems from "./items";

export default async function OrderPage() {
  const [t, cart, catalog] = await Promise.all([
    getTranslations("Order"),
    getCurrentCartContentAction(),
    getCatalog(),
  ]);
  const productIds = cart.content.items
    ?.map((item) => item.productId)
    .filter((id) => typeof id === "string");
  const products = productIds?.length
    ? await getDb()
        .select()
        .from(productsSchema)
        .where(inArray(productsSchema.id, productIds))
    : [];

  return (
    <Container className="w-full" mt="4">
      <Steps current={0} />
      <h1 className="mb-2">{t("title")}</h1>
      <OrderItems
        cart={cart.content}
        products={products}
        canOrder={catalog.length > 0}
      />
    </Container>
  );
}
