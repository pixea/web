import { getLocale } from "next-intl/server";
import { AccessControl } from "../../shared-cart";
import { readCart, startCart, hasSharedCart } from "@/db/cart";
import { activeProducts } from "@/hooks/useCart/editor";
import type { Locales } from "@/i18n/locales";
import OrderEditor from "./editor";

export default async function OrderItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ productId?: string; bag?: string }>;
}) {
  const { id } = await params;
  const { productId, bag } = await searchParams;
  const locale = (await getLocale()) as Locales;
  const current = await readCart();
  if (!current && (await hasSharedCart()))
    return (
      <div className="mx-auto max-w-lg p-6">
        <AccessControl shared />
      </div>
    );
  const cart = current ?? (await startCart());
  const item = cart.content.items?.find((line) => line.id === id);
  return (
    <OrderEditor
      cart={cart}
      products={await activeProducts(locale)}
      item={item ?? { id, productId }}
      bag={bag === "1"}
    />
  );
}
