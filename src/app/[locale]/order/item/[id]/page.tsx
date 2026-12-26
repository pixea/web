import { getLocale } from "next-intl/server";
import { readCart, startCart } from "@/db/cart";
import { activeProducts } from "@/hooks/useCart/editor";
import type { Locales } from "@/i18n/locales";
import OrderEditor from "./editor";

export default async function OrderItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ productId?: string }>;
}) {
  const { id } = await params;
  const { productId } = await searchParams;
  const locale = (await getLocale()) as Locales;
  const cart = (await readCart()) ?? (await startCart());
  const item = cart.content.items?.find((line) => line.id === id);
  return (
    <OrderEditor
      cart={cart}
      products={await activeProducts(locale)}
      item={item ?? { id, productId }}
    />
  );
}
