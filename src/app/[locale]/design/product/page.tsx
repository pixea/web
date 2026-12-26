"use client";

import { ProductView } from "@/components/shop/product-view";
import { products, sizes, type ProductId } from "../sample";
import { useCopy, useDesign } from "../state";

export default function ProductScreen() {
  const { t, money } = useCopy();
  const { draft, other, startProduct } = useDesign();
  const from = (id: ProductId) =>
    `${t.from} ${money(products.find((p) => p.id === id)!.prices[0])}`;
  const [name, description] = other
    ? [t.other, undefined]
    : t.products[draft.product];
  return (
    <ProductView
      key={other ? "other" : draft.product}
      name={name}
      description={description}
      image={
        other ? null : products.find(({ id }) => id === draft.product)!.image
      }
      price={from(draft.product)}
      sizes={sizes}
      options={!other && draft.product === "prints" ? [t.finish] : []}
      order="/design/photos"
      more={products
        .filter(({ id }) => other || id !== draft.product)
        .map(({ id, image }) => ({
          id,
          image,
          name: t.products[id][0],
          price: from(id),
          href: "/design/product",
          onClick: () => {
            startProduct(id);
            // The address stays the same, so the page has to go up itself.
            window.scrollTo(0, 0);
          },
        }))}
    />
  );
}
