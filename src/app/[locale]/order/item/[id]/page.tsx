import { getLocale } from "next-intl/server";
import { EndedCart } from "../../shared-cart";
import { readCart, startCart, hasSharedCart } from "@/db/cart";
import { activeProducts } from "@/shop/cart/editor";
import type { Locales } from "@/i18n/locales";
import OrderEditor from "./editor";

export default async function OrderItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    productId?: string;
    bag?: string;
    flow?: string;
    gallery?: string;
  }>;
}) {
  const { id } = await params;
  const { productId, bag, flow, gallery } = await searchParams;
  const locale = (await getLocale()) as Locales;
  const current = await readCart();
  if (!current && (await hasSharedCart())) return <EndedCart />;
  const cart = current ?? (await startCart());
  const item = cart.content.items?.find((line) => line.id === id);
  return (
    <OrderEditor
      cart={cart}
      products={await activeProducts(locale)}
      item={item ?? { id, productId }}
      galleryFlow={
        gallery &&
        (flow === "quick" || flow === "describe") &&
        item?.files?.items.some((photo) =>
          photo.s3Key.startsWith("gallery/" + gallery + "/"),
        )
          ? flow
          : undefined
      }
      prefill={!item && !!productId}
      bag={bag === "1"}
    />
  );
}
