"use client";

import { HomeView } from "@/components/shop/home-view";
import { products, sizes } from "../sample";
import { useCopy, useDesign } from "../state";

export default function HomeScreen() {
  const { t, money } = useCopy();
  const { startProduct } = useDesign();
  return (
    <HomeView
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
