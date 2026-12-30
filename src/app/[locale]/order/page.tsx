import { PlusIcon } from "@heroicons/react/24/outline";
import { Link } from "@/i18n/navigation";
import { Container } from "@radix-ui/themes";
import { getTranslations, getLocale } from "next-intl/server";
import { EndedCart, LiveCart, PreviousCart } from "./shared-cart";
import { readCart, startCart, hasSharedCart } from "@/db/cart";
import type { Locales } from "@/i18n/locales";
import { activeProducts } from "@/hooks/useCart/editor";
import { quoteItem } from "@/utils/pricing";
import { Steps } from "@/components/shop/steps";
import OrderEditor from "./item/[id]/editor";
import OrderItems from "./items";
import { Undo } from "./item/[id]/changes";
import { RemovalNotice } from "./remove";
import Checkout from "./checkout";

export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ bag?: string }>;
}) {
  const t = await getTranslations("Order");
  const locale = (await getLocale()) as Locales;
  const current = await readCart();
  if (!current && (await hasSharedCart())) return <EndedCart />;
  const cart = current ?? (await startCart());
  const items = cart.content.items ?? [];
  const products = await activeProducts(locale);
  const { bag } = await searchParams;

  const lines = items.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
    return { item, product, quote: quoteItem(product, item) };
  });
  const ready =
    lines.length > 0 &&
    lines.every(({ quote, item }) => quote.ok && !item.needsConfirmation);
  const undo = cart.content.undo && (
    <div className="mb-5">
      <Undo id={cart.content.undo.id} kind={cart.content.undo.kind} />
    </div>
  );
  const notice = <RemovalNotice key="notice" count={lines.length} />;
  // An empty bag is the photo picker itself, with nothing to click in between.
  if (
    !items.length ||
    (items.length === 1 && bag !== "1" && !(bag === "resume" && ready))
  ) {
    return (
      <>
        {notice}
        {!items.length && undo && (
          <Container className="w-full" mt="4">
            {undo}
          </Container>
        )}
        <OrderEditor
          cart={cart}
          products={products}
          item={
            items[0] ?? { id: crypto.randomUUID(), productId: products[0]?.id }
          }
        />
      </>
    );
  }

  const addItem = products.length > 0 && (
    <Link href="/order/selection" className="text-link gap-1.5">
      <PlusIcon aria-hidden className="size-5" />
      {t("addItem")}
    </Link>
  );
  const liveCart = (
    <LiveCart
      saved={cart.content.saved}
      resumed={!!cart.access}
      authenticated={cart.source === "user"}
    />
  );
  return (
    <>
      {notice}
      <Container className="w-full" mt="4">
        {cart.access?.resume.previous && <PreviousCart />}
        {undo}
        {ready ? (
          <Checkout addItem={addItem} liveCart={liveCart} lines={lines} />
        ) : (
          <>
            {liveCart}
            <Steps current={0} back={{ to: "/", place: "home" }} />
            <div className="grid gap-4">
              {!products.length && (
                <Link className="text-link justify-self-start" href="/contact">
                  {t("contact")}
                </Link>
              )}
              <OrderItems lines={lines} />
              {addItem}
            </div>
          </>
        )}
      </Container>
    </>
  );
}
