import { getPathname } from "@/i18n/routing";
import Phone from "./item/[id]/files/phone";
import { Link } from "@/i18n/navigation";
import { Container } from "@radix-ui/themes";
import { getTranslations, getLocale } from "next-intl/server";
import { AccessControl, LiveCart, PreviousCart } from "./shared-cart";
import { readCart, startCart, hasSharedCart } from "@/db/cart";
import type { Locales } from "@/i18n/locales";
import { activeProducts, shareView } from "@/hooks/useCart/editor";
import { quoteItem } from "@/utils/pricing";
import { PrintPair } from "@/components/print-pair";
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
  if (items.length <= 1 && bag !== "1" && !(bag === "resume" && ready)) {
    return (
      <OrderEditor
        cart={cart}
        products={products}
        item={
          items[0] ?? { id: crypto.randomUUID(), productId: products[0]?.id }
        }
      />
    );
  }

  const first = items.find(
    (line) =>
      line.id && products.some((product) => product.id === line.productId),
  );
  const otherDevice = !!first && !cart.access;
  const header = (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4">
      <h1>{t("title")}</h1>
      {products.length > 0 && lines.length > 0 && (
        <Link href="/order/selection" className="text-link font-semibold">
          {t("addItem")}
        </Link>
      )}
    </div>
  );
  const liveCart = (
    <LiveCart
      saved={cart.content.saved}
      shared={!!cart.access}
      expires={share?.expires}
      authenticated={cart.source === "user"}
    />
  );
  return (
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
      <RemovalNotice count={lines.length} />
      {cart.content.undo && (
        <div className="mb-5">
          <Undo id={cart.content.undo.id} kind={cart.content.undo.kind} />
        </div>
      )}
      {(!cart.access || cart.access.resume) && ready ? (
        <Checkout header={header} liveCart={liveCart} lines={lines} />
      ) : (
        <>
          {liveCart}
          <Steps current={0} />
          {header}
          <div className="grid gap-7">
            {!lines.length && (
              <div className="panel flex flex-col items-center gap-6 !px-6 !py-12 text-center md:!py-16">
                <span className="w-52 max-w-full sm:w-64">
                  <PrintPair />
                </span>
                <p className="text-lg">{t("empty")}</p>
                {products.length > 0 && (
                  <Link href="/order" className="btn btn-main">
                    {t("choose")}
                  </Link>
                )}
              </div>
            )}
            {!products.length && (
              <Link className="text-link justify-self-start" href="/contact">
                {t("contact")}
              </Link>
            )}
            <OrderItems lines={lines} />
          </div>
        </>
      )}
      {otherDevice && !share?.joined && (
        <div className="mt-8 border-t border-[var(--line)] pt-4">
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
      )}
    </Container>
  );
}
