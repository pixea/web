import { PlusIcon } from "@heroicons/react/24/outline";
import { Link } from "@/i18n/navigation";
import { Container } from "@radix-ui/themes";
import { getTranslations, getLocale } from "next-intl/server";
import { EndedCart, LiveCart, PreviousCart } from "./shared-cart";
import { readCart, startCart, hasSharedCart } from "@/db/cart";
import type { Locales } from "@/i18n/locales";
import { activeProducts } from "@/hooks/useCart/editor";
import { quoteItem } from "@/utils/pricing";
import { editorPhoto } from "@/utils/photo-fit";
import { quoteCart } from "@/shop/orders";
import { service } from "@/shop/instructions/service";
import { draftOf, planned, unusedFiles } from "@/shop/request";
import OrderEditor from "./item/[id]/editor";
import { reviewItems } from "./items";
import Review from "./review";
import { Undo } from "./item/[id]/changes";
import { RemovalNotice } from "./remove";
import Checkout from "./checkout";

export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ bag?: string; step?: string }>;
}) {
  const t = await getTranslations("Order");
  const locale = (await getLocale()) as Locales;
  const current = await readCart();
  if (!current && (await hasSharedCart())) return <EndedCart />;
  const cart = current ?? (await startCart());
  const items = cart.content.items ?? [];
  const products = await activeProducts(locale);
  const { bag, step } = await searchParams;
  const { request } = cart.content;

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
  // New files wait in an item of their own until the customer says what they
  // should become. An empty bag is the file picker itself.
  const files = step === "files";
  const single =
    items.length === 1 &&
    !planned(cart.content, items[0].id) &&
    !step &&
    bag !== "1" &&
    !(bag === "resume" && ready);
  if (!items.length || files || single) {
    const item = files
      ? (draftOf(cart.content) ?? (request ? undefined : items.at(-1)))
      : items[0];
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
          files={files}
          bag={files && items.some((line) => line.id !== item?.id)}
          item={item ?? { id: crypto.randomUUID(), productId: products[0]?.id }}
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
  const checkout = ready && step !== "print";
  const quote = checkout ? undefined : await quoteCart(cart);
  return (
    <>
      {notice}
      <Container className="w-full" mt="4">
        {cart.access?.resume.previous && <PreviousCart />}
        {undo}
        {checkout ? (
          <Checkout addItem={addItem} liveCart={liveCart} lines={lines} />
        ) : (
          <>
            {liveCart}
            {!products.length && (
              <Link className="text-link" href="/contact">
                {t("contact")}
              </Link>
            )}
            <Review
              cartId={cart.content.id}
              saved={cart.content.saved}
              assisted={!!service()}
              items={await reviewItems(cart.content, lines, quote?.lines)}
              files={(request?.files ?? []).map((file) => {
                const { metadata } = editorPhoto(file);
                return {
                  id: file.id,
                  number: file.number,
                  src: file.hasThumbnail
                    ? "/api/s3/thumbnail/" + file.s3Key
                    : undefined,
                  type: file.name.split(".").pop()?.toUpperCase(),
                  width: metadata?.width as number | undefined,
                  height: metadata?.height as number | undefined,
                };
              })}
              unused={unusedFiles(cart.content).map(({ number }) => number)}
              text={request?.text}
              subtotal={quote?.subtotal}
              waiting={items.some((item) => item.needsConfirmation)}
              addItem={request ? undefined : addItem}
            />
          </>
        )}
      </Container>
    </>
  );
}
