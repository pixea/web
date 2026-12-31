import { PlusIcon } from "@heroicons/react/24/outline";
import { getPathname } from "@/i18n/routing";
import Phone from "./item/[id]/files/phone";
import { Link } from "@/i18n/navigation";
import { Container } from "@radix-ui/themes";
import { getTranslations, getLocale } from "next-intl/server";
import { AccessControl, LiveCart, PreviousCart } from "./shared-cart";
import { readCart, startCart, hasSharedCart } from "@/db/cart";
import type { Locales } from "@/i18n/locales";
import { activeProducts, shareView } from "@/shop/cart/editor";
import { reviewCart } from "@/shop/orders";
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
  if (!current && (await hasSharedCart()))
    return (
      <div className="mx-auto max-w-lg p-6">
        <AccessControl shared />
      </div>
    );
  const cart = current ?? (await startCart());
  const share = shareView(cart.content);
  const sharing = await getTranslations("Phone");
  const finish = await getTranslations("OrderItem");
  const items = cart.content.items ?? [];
  const products = await activeProducts(locale);
  const { bag } = await searchParams;

  const review = reviewCart(cart, products);
  const { lines } = review;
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
    (items.length === 1 &&
      // Photos just added to an empty bag still need their settings confirmed.
      (bag === "1" ? items[0].needsConfirmation : !(bag === "resume" && ready)))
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

  const first = items.find(
    (line) =>
      line.id && products.some((product) => product.id === line.productId),
  );
  // The way on from a bag that is not ready: the first item to finish.
  const unfinished = lines.find(
    ({ quote, item, product }) =>
      item.id && product && (!quote.ok || item.needsConfirmation),
  );
  const otherDevice = !!first && !cart.access;
  const addItem = products.length > 0 && (
    <Link href="/order/selection" className="text-link gap-1.5">
      <PlusIcon aria-hidden className="size-5" />
      {t("addItem")}
    </Link>
  );
  const liveCart = (
    <LiveCart
      saved={cart.content.saved}
      shared={!!cart.access}
      expires={share?.expires}
      authenticated={cart.source === "user"}
    />
  );
  const device = otherDevice && !share?.joined && (
    <div className="other-device mt-8 border-t border-[var(--line)] pt-4">
      <Phone
        view={{
          cartId: cart.content.id,
          share,
          item: { id: first!.id!, productId: first!.productId! },
        }}
        authenticated={cart.source === "user"}
        shared={false}
        redirect={getPathname({
          locale,
          href: { pathname: "/order", query: { bag: 1 } },
        })}
      />
    </div>
  );
  return (
    <>
      {notice}
      <Container className="w-full" mt="4">
        {cart.access?.resume
          ? cart.access.resume.previous && <PreviousCart />
          : share &&
            (!otherDevice || share.joined) && (
              <AccessControl share={share} shared={!!cart.access} />
            )}
        {cart.access && !cart.access.resume && (
          <p className="mb-4 text-sm">{sharing("owner")}</p>
        )}
        {undo}
        {(!cart.access || cart.access.resume) && ready ? (
          <Checkout addItem={addItem} liveCart={liveCart} review={review} />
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
              {unfinished && (
                <Link
                  href={{
                    pathname: "/order/item/[id]",
                    params: { id: unfinished.item.id! },
                    query: { bag: 1 },
                  }}
                  className="btn btn-main w-full sm:w-auto sm:justify-self-end sm:px-8"
                >
                  {finish("continue")}
                </Link>
              )}
            </div>
          </>
        )}
        {device}
      </Container>
    </>
  );
}
