import { currentCart } from "@/db/cart";
import { getLocale } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { bag, catalog, customer, visibleBag, publicProduct } from "@/shop/bag";
import { merchant } from "@/shop/payment";
import { rates, reward } from "@/shop/delivery";
import OrderFlow from "./flow";

export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ productId?: string; step?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  const { productId, step } = await searchParams;
  const [{ email, user, reduction }, products, cart] = await Promise.all([
    customer(),
    catalog(),
    currentCart(),
  ]);
  const rows = visibleBag(bag(cart.content, products, reduction));
  const saved = {
    email: user?.email ?? "",
    name: user?.name ?? "",
    phone: user?.phone ?? "",
    ...user?.address,
  };
  return (
    <OrderFlow
      locale={locale}
      initial={rows}
      offers={products.map(publicProduct)}
      productId={productId}
      checkout={step === "checkout"}
      signedIn={!!user}
      saved={saved}
      transfer={!!merchant()}
      rates={rates()}
      percent={(await reward(email))?.percent ?? 0}
    />
  );
}
