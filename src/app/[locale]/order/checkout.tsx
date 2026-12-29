import { getLocale, getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { readCart } from "@/db/cart";
import { SupportLinks } from "@/components/shop-info";
import { termsVersion } from "@/lib/policies";
import { digest, quoteCart } from "@/shop/orders";
import { shipping, merchant } from "@/shop/delivery";
import { copy } from "@/shop/copy";
import type { Locales } from "@/i18n/locales";
import CheckoutForm from "@/components/shop/checkout-form";
import { Steps } from "@/components/shop/steps";
import { delivery as sampleDelivery } from "../design/sample";
import { placeOrder, recoverOrder } from "./actions";
import OrderItems, { type OrderItem } from "./items";

export default async function Checkout({
  addItem,
  liveCart,
  lines,
}: {
  addItem: React.ReactNode;
  liveCart: React.ReactNode;
  lines: OrderItem[];
}) {
  const cart = await readCart();
  const order = await getTranslations("Order");
  const waiting = (note?: React.ReactNode) => (
    <>
      {liveCart}
      <Steps current={0} />
      <h1 className="mb-6">{order("title")}</h1>
      <div className="grid gap-4">
        <OrderItems lines={lines} />
        {addItem}
        {note}
      </div>
    </>
  );
  if (
    (cart?.access && !cart.access.resume) ||
    !cart?.content.items?.length ||
    cart.content.items.some((i) => i.needsConfirmation)
  )
    return waiting();
  const locale = (await getLocale()) as Locales;
  const t = copy[locale];
  const sample =
    process.env.PIXEA_ENVIRONMENT === "preview" && !process.env.PIXEA_SHIPPING;
  const config = sample ? sampleDelivery : shipping();
  const terms = termsVersion(locale);
  if (!config || !terms)
    return waiting(
      <p className="panel flex flex-wrap gap-x-3 gap-y-1">
        {t.paused} <SupportLinks />
      </p>,
    );
  const quote = await quoteCart(cart);
  if (!quote) return waiting(<p role="status">{t.fix}</p>);
  const user = (await auth())?.user;
  const country = user?.address?.country?.toLowerCase();
  return (
    <CheckoutForm
      addItem={addItem}
      liveCart={liveCart}
      back={{
        pathname: "/order/item/[id]",
        params: { id: lines.at(-1)!.item.id! },
      }}
      place={sample ? undefined : placeOrder}
      recover={sample ? undefined : recoverOrder}
      items={<OrderItems lines={lines} priced={quote.lines} />}
      locale={locale}
      config={config}
      bankRevision={digest([config, merchant()])}
      subtotal={quote.subtotal}
      reward={quote.reward}
      revision={quote.revision}
      cartKey={digest([cart.source, cart.content.id])}
      firstItem={digest([
        quote.lines[0].item.id,
        quote.lines[0].item.files.items[0]?.s3Key,
      ])}
      reminder={!!cart.access?.resume}
      storageKey={cart.access?.resume ? "pixea.checkout.resume" : undefined}
      email={user?.email ?? ""}
      phone={user?.phone ?? ""}
      saved={!country || country === "sk" ? user?.address : undefined}
      terms={terms}
    />
  );
}
