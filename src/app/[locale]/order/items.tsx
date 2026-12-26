"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Alert } from "@/components/shop/alert";
import { OrderLine } from "@/components/shop/order-line";
import { OrderSummary } from "@/components/shop/order-summary";
import { toSize } from "@/components/shop/print";
import type { Product } from "@/db/schema";
import type { ShoppingCart } from "@/db/validation";
import useCart from "@/hooks/useCart/useCart";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/routing";
import { calculateItemPrice } from "@/utils/pricing";

export default function OrderItems({
  cart: initialCart,
  products,
  canOrder,
}: {
  cart: ShoppingCart;
  products: Product[];
  canOrder: boolean;
}) {
  const t = useTranslations("Order");
  const print = useTranslations("Print");
  const help = useTranslations("OrderItem");
  const locale = useLocale() as Locales;
  const { cart, removeCartItem, isPending } = useCart(initialCart);
  const [failed, setFailed] = useState(false);

  const lines = (cart.items ?? []).map((item) => {
    const product = products.find(({ id }) => id === item.productId);
    const files = item.files?.items ?? [];
    return {
      id: item.id!,
      name: product?.name[locale] ?? "",
      size: item.size ? toSize(item.size.dimensions) : undefined,
      photos: files.map(({ id, s3Key, hasThumbnail }) => ({
        id,
        src: hasThumbnail ? "/api/s3/thumbnail/" + s3Key : undefined,
      })),
      copies: item.files?.pieces || 1,
      price: item.price ?? (product ? calculateItemPrice(product, item) : 0),
    };
  });

  const closed = !canOrder && (
    <p>
      {help("unavailable")}{" "}
      <Link href="/contact" className="text-link">
        {help("contact")}
      </Link>
    </p>
  );
  if (!lines.length)
    return (
      closed || (
        <div className="panel mt-4 flex flex-col items-start gap-4">
          <p>{t("empty")}</p>
          <Link href="/order/selection" className="btn btn-main">
            {t("choose")}
          </Link>
        </div>
      )
    );

  return (
    <div className="grid items-start gap-x-14 gap-y-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0">
        <ul>
          {lines.map(({ id, ...line }) => (
            <OrderLine
              key={id}
              {...line}
              actions={
                <>
                  <Link
                    href={{ pathname: "/order/item/[id]", params: { id } }}
                    aria-label={`${print("edit")}: ${line.name}`}
                    className="text-link"
                  >
                    {print("edit")}
                  </Link>
                  <button
                    type="button"
                    disabled={isPending}
                    aria-label={`${print("remove")}: ${line.name}`}
                    className="text-link !text-[var(--muted)]"
                    onClick={() => {
                      setFailed(false);
                      removeCartItem(id).catch(() => setFailed(true));
                    }}
                  >
                    {print("remove")}
                  </button>
                </>
              }
            />
          ))}
        </ul>
        {failed && (
          <div className="mt-3">
            <Alert>{t("removeFailed")}</Alert>
          </div>
        )}
        {closed || (
          <Link
            href="/order/selection"
            className="text-link mt-3 font-semibold"
          >
            {print("another")}
          </Link>
        )}
      </div>
      <OrderSummary
        prints={lines.reduce((sum, l) => sum + l.photos.length * l.copies, 0)}
        total={lines.reduce((sum, { price }) => sum + price, 0)}
      >
        <p className="text-sm text-[var(--muted)]">{t("checkout")}</p>
        <Link href="/contact" className="btn btn-main">
          {t("contact")}
        </Link>
      </OrderSummary>
    </div>
  );
}
