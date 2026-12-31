"use client";

import { HomeView } from "@/components/shop/home-view";
import type { ShopDetails } from "@/lib/shop-details";
import { products, sizes } from "../sample";
import { useCopy, useDesign } from "../state";

export default function HomeScreen({ details }: { details: ShopDetails }) {
  const { t, money } = useCopy();
  const { startProduct } = useDesign();
  return (
    <HomeView
      details={details}
      sizes={sizes}
      start="/design/photos"
      products={products.map(({ id, image, prices }) => ({
        id,
        image,
        name: t.products[id][0],
        description: t.products[id][1],
        price: `${t.from} ${money(prices[0])}`,
        href: "/design/product",
        onClick: () => startProduct(id),
      }))}
    />
  );
}
