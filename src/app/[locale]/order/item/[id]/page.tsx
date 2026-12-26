import { notFound } from "next/navigation";
import { Container } from "@radix-ui/themes";

import Form from "./form";
import { auth } from "@/auth";
import { getCurrentCartContentAction } from "@/hooks/useCart/actions";
import getDb from "@/db";
import { eq } from "drizzle-orm";
import { products } from "@/db/schema";
import { getCatalog } from "@/lib/catalog";

const OrderItemPage = async ({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ productId?: string }>;
}) => {
  const { id } = await params;
  const { productId: queryProductId } = await searchParams;

  const session = await auth();
  const cart = await getCurrentCartContentAction();

  const item = cart.content?.items?.find((item) => item.id === id);
  const productId = item?.productId || queryProductId;
  if (
    !productId ||
    !(await getCatalog()).some((listing) => listing.id === productId)
  ) {
    notFound();
  }
  const product = await getDb().query.products.findFirst({
    where: eq(products.id, productId),
  });
  if (!product) {
    notFound();
  }

  return (
    <Container className="w-full" mt="4">
      <Form
        session={session}
        initialCart={cart.content}
        itemId={id}
        product={product}
      />
    </Container>
  );
};

export default OrderItemPage;
