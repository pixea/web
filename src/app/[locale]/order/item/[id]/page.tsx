import { studioForSite } from "@/studios/server";
import { notFound } from "next/navigation";
import { currentCart } from "@/db/cart";
import { bag, catalog, customer, publicProduct, visibleBag } from "@/shop/bag";
import { configure } from "@/shop/pricing";
import Form from "./form";

export default async function OrderItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ productId?: string }>;
}) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) notFound();
  const { productId } = await searchParams;
  const [cart, products, { reduction, user }, studio] = await Promise.all([
    currentCart(),
    catalog(),
    customer(),
    studioForSite(),
  ]);
  const item = cart.content.items?.find((row) => row.id === id);
  const product = products.find((p) => p.id === (item?.productId ?? productId));
  if (!product) notFound();
  const [row] = item
    ? visibleBag(
        await bag({ ...cart.content, items: [item] }, products, reduction),
      )
    : [];
  const initial =
    row?.item ??
    configure(product, {
      productId: product.id,
      files: { pieces: 1, items: [] },
      configuration: [],
    });
  return (
    <Form
      key={id}
      single={(cart.content.items?.length ?? 0) === 1}
      id={id}
      initial={initial}
      row={row}
      products={products.map(publicProduct)}
      signedIn={!!user}
      canSignIn={!studio}
    />
  );
}
