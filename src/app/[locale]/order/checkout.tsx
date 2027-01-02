import { currentShipping } from "@/shop/current-shipping";
import { getLocale } from "next-intl/server";
import { auth } from "@/auth";
import { can } from "@/lib/acl";
import { SupportLinks } from "@/components/shop-info";
import { termsVersion } from "@/lib/policies";
import { digest, priceCart, type reviewCart } from "@/shop/orders";
import { merchant } from "@/shop/delivery";
import { copy } from "@/shop/copy";
import type { Locales } from "@/i18n/locales";
import CheckoutForm from "@/components/shop/checkout-form";
import { StepBar, Steps } from "@/components/shop/steps";
import { delivery as sampleDelivery } from "../design/sample";
import { placeOrder, recoverOrder } from "./actions";
import OrderItems from "./items";

const files = { pathname: "/order", query: { step: "files" } } as const;
const print = { pathname: "/order", query: { step: "print" } } as const;

export default async function Checkout({
  addItem,
  liveCart,
  review,
}: {
  addItem: React.ReactNode;
  liveCart: React.ReactNode;
  review: ReturnType<typeof reviewCart>;
}) {
  const { cart, lines } = review;
  const waiting = (note?: React.ReactNode) => (
    <>
      {liveCart}
      <Steps current={2} links={[files, print]} />
      <div className="grid gap-4">
        <OrderItems lines={lines} />
        {addItem}
        {note}
      </div>
      <StepBar back={print}>{null}</StepBar>
    </>
  );
  const locale = (await getLocale()) as Locales;
  const t = copy[locale];
  const sample =
    process.env.PIXEA_ENVIRONMENT === "preview" && !process.env.PIXEA_SHIPPING;
  const config = await currentShipping(sample ? sampleDelivery : undefined);
  const terms = await termsVersion(locale);
  if (!config || !terms)
    return waiting(
      <p className="panel flex flex-wrap gap-x-3 gap-y-1">
        {t.paused} <SupportLinks />
      </p>,
    );
  const quote = await priceCart(review);
  if (!quote) return waiting(<p role="status">{t.fix}</p>);
  const user = (await auth())?.user;
  const country = user?.address?.country?.toLowerCase();
  return (
    <CheckoutForm
      addItem={addItem}
      liveCart={liveCart}
      steps={[files, print]}
      place={sample ? undefined : placeOrder}
      recover={sample ? undefined : recoverOrder}
      items={<OrderItems lines={lines} priced={quote.lines} />}
      locale={locale}
      config={config}
      bankRevision={digest([config, merchant()])}
      subtotal={quote.subtotal}
      reward={quote.reward}
      revision={quote.revision}
      draftCartId={cart.access ? undefined : cart.content.id}
      cartKey={digest([cart.source, cart.content.id])}
      firstItem={digest([
        quote.lines[0].item.id,
        quote.lines[0].item.files.items[0]?.s3Key,
      ])}
      reminder={!!cart.access}
      storageKey={cart.access ? "pixea.checkout.resume" : undefined}
      email={user?.email ?? ""}
      phone={user?.phone ?? ""}
      studio={config.transfer && !cart.access && can(user, "manageGalleries")}
      saved={!country || country === "sk" ? user?.address : undefined}
      terms={terms}
    />
  );
}
