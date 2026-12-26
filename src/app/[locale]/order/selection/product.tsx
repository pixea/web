"use client";

import type { ComponentProps } from "react";
import { ProductTile } from "@/components/shop/product-tile";
import { useRouter } from "@/i18n/navigation";

export default function ProductChoice({
  id,
  tile,
}: {
  id: string;
  tile: ComponentProps<typeof ProductTile>;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="block size-full text-left"
      onClick={() =>
        router.push({
          pathname: "/order/item/[id]",
          params: { id: crypto.randomUUID() },
          query: { productId: id },
        })
      }
    >
      <ProductTile {...tile} className="aspect-[3/2] flex-none" />
    </button>
  );
}
