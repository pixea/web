import { getLocale } from "next-intl/server";
import { auth } from "@/auth";
import { readCart } from "@/db/cart";
import { PolicyLinks, SupportLinks } from "@/components/shop-info";
import { digest, quoteCart } from "@/shop/orders";
import { shipping, merchant } from "@/shop/delivery";
import { copy } from "@/shop/copy";
import type { Locales } from "@/i18n/locales";
import CheckoutForm from "./checkout-form";

export default async function Checkout() {
  const cart = await readCart();
  if (!cart?.content.items?.length) return null;
  const locale = (await getLocale()) as Locales;
  const t = copy[locale];
  const config = shipping();
  if (!config)
    return (
      <p>
        {t.paused} <SupportLinks />
      </p>
    );
  const quote = await quoteCart(cart);
  if (!quote) return <p role="status">{t.fix}</p>;
  const user = (await auth())?.user;
  return (
    <CheckoutForm
      locale={locale}
      config={config}
      bankRevision={digest([config, merchant()])}
      subtotal={quote.subtotal}
      reward={quote.reward}
      revision={quote.revision}
      itemId={quote.lines[0].item.id}
      email={user?.email ?? ""}
      phone={user?.phone ?? ""}
      saved={user?.address}
    >
      <PolicyLinks />
    </CheckoutForm>
  );
}
