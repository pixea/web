import { Container } from "@radix-ui/themes";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { editorView, printOptions } from "@/shop/cart/editor";
import type { ActiveCart } from "@/db/cart";
import type { Product } from "@/db/schema";
import type { ShoppingCartItem } from "@/db/validation";
import { service } from "@/shop/instructions/service";
import { getStartingPrice } from "@/lib/tiles";
import { planned } from "@/shop/request";
import { editorPhoto } from "@/utils/photo-fit";
import { PreviousCart } from "../../shared-cart";
import Form from "./form";

export default async function OrderEditor({
  cart,
  products,
  item,
  bag,
  files,
  prefill,
  galleryFlow,
}: {
  cart: ActiveCart;
  products: Product[];
  item: ShoppingCartItem;
  /** The customer opened this item from the bag. */
  bag?: boolean;
  /** Starts with the files rather than with what to print. */
  files?: boolean;
  prefill?: boolean;
  galleryFlow?: "quick" | "describe";
}) {
  const product = products.find((entry) => entry.id === item.productId);
  if (!product) {
    const t = await getTranslations("OrderItem");
    const order = await getTranslations("Order");
    return (
      <Container className="w-full" mt="4">
        <h1>{order("title")}</h1>
        <p className="mb-5 mt-3">
          {products.length ? t("errors.product") : t("unavailable")}
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {products.length > 0 && (
            <Link href="/order/selection" className="btn btn-main">
              {order("addItem")}
            </Link>
          )}
          {cart.content.items?.length ? (
            <Link
              href={{ pathname: "/order", query: { bag: 1 } }}
              className="btn btn-quiet"
            >
              {t("bag")}
            </Link>
          ) : null}
          <Link href="/contact" className="text-link">
            {t("contact")}
          </Link>
        </div>
      </Container>
    );
  }
  return (
    <Container className="w-full" mt="4">
      {cart.access?.resume.previous && <PreviousCart />}
      <Form
        resumed={!!cart.access}
        key={item.id}
        assisted={galleryFlow ? galleryFlow === "describe" : !!service()}
        quick={galleryFlow === "quick"}
        authenticated={cart.source === "user" && !cart.access}
        initial={await editorView(cart.content, product, item)}
        products={await Promise.all(
          products.map(async (product) => ({
            ...printOptions(product),
            price: await getStartingPrice(product),
          })),
        )}
        planned={planned(cart.content, item.id)}
        request={(cart.content.request?.files ?? []).map((file) => ({
          ...editorPhoto(file),
          number: file.number,
        }))}
        prefill={prefill}
        start={files}
        others={
          !!bag || !!cart.content.items?.some((line) => line.id !== item.id)
        }
      />
    </Container>
  );
}
