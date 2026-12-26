import { getLocale } from "next-intl/server";
import { auth } from "@/auth";
import { readCart } from "@/db/cart";
import { PolicyLinks, SupportLinks } from "@/components/shop-info";
import { digest, quoteCart } from "@/shop/orders";
import { shipping, merchant } from "@/shop/delivery";
import { copy } from "@/shop/copy";
import type { Locales } from "@/i18n/locales";
import CheckoutForm from "./checkout-form";

export default async function Checkout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cart = await readCart();
  if (!cart?.content.items?.length) return children;
  const locale = (await getLocale()) as Locales;
  const t = copy[locale];
  const config = shipping();
  if (!config)
    return (
      <>
        {children}
        <p className="flex flex-wrap gap-x-3 gap-y-1">
          {t.paused} <SupportLinks />
        </p>
      </>
    );
  const quote = await quoteCart(cart);
  if (!quote)
    return (
      <>
        {children}
        <p role="status">{t.fix}</p>
      </>
    );
  const user = (await auth())?.user;
  return (
    <CheckoutForm
      items={children}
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
      email={user?.email ?? ""}
      phone={user?.phone ?? ""}
      saved={user?.address}
    >
      <PolicyLinks />
    </CheckoutForm>
  );
}
