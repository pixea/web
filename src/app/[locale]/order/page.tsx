import { Link } from "@/i18n/navigation";
import { Container } from "@radix-ui/themes";
import { getTranslations, getLocale } from "next-intl/server";
import { readCart, startCart } from "@/db/cart";
import type { Locales } from "@/i18n/locales";
import { activeProducts } from "@/hooks/useCart/editor";
import { quoteItem } from "@/utils/pricing";
import { Steps } from "@/components/shop/steps";
import OrderEditor from "./item/[id]/editor";
import OrderItems from "./items";
import { RemovalNotice } from "./remove";
import Checkout from "./checkout";

export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ bag?: string }>;
}) {
  const t = await getTranslations("Order");
  const locale = (await getLocale()) as Locales;
  const cart = (await readCart()) ?? (await startCart());
  const items = cart.content.items ?? [];
  const products = await activeProducts(locale);
  const { bag } = await searchParams;

  if (bag !== "1" && items.length <= 1) {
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

  const lines = items.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
    return { item, product, quote: quoteItem(product, item) };
  });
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
  const list = <OrderItems lines={lines} />;
  return (
    <Container className="w-full" mt="4">
      <RemovalNotice count={lines.length} />
      {lines.length > 0 && lines.every(({ quote }) => quote.ok) ? (
        <Checkout header={header}>{list}</Checkout>
      ) : (
        <>
          <Steps current={0} />
          {header}
          <div className="grid max-w-3xl gap-7">
            {!lines.length && (
              <div className="grid justify-items-start gap-5">
                <p>{t("empty")}</p>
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
            {list}
          </div>
        </>
      )}
    </Container>
  );
}
