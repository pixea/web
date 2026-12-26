import { auth } from "@/auth";
import getDb from "@/db";
import { revalidatePath } from "next/cache";
import { getPathname } from "@/i18n/routing";
import Phone from "./item/[id]/files/phone";
import { Link } from "@/i18n/navigation";
import { Container } from "@radix-ui/themes";
import { getTranslations, getLocale } from "next-intl/server";
import { AccessControl, LiveCart } from "./shared-cart";
import { readCart, startCart, hasSharedCart } from "@/db/cart";
import type { Locales } from "@/i18n/locales";
import { activeProducts, shareView } from "@/hooks/useCart/editor";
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

  const account =
    cart.source === "user" && !cart.access
      ? await getDb()
          .$client.prepare(
            "SELECT reminderLocale FROM user WHERE id=? AND emailVerified IS NOT NULL",
          )
          .bind(cart.userId)
          .first<{ reminderLocale: string | null }>()
      : null;
  async function preference() {
    "use server";
    const who = (await auth())?.user;
    if (!who?.verified || !who.id) return;
    await getDb()
      .$client.prepare("UPDATE user SET reminderLocale=? WHERE id=?")
      .bind(account?.reminderLocale ? null : locale, who.id)
      .run();
    revalidatePath("/[locale]/order", "page");
  }
  const reminder = account && (
    <form action={preference} className="my-4 text-sm">
      <button className="text-link">
        {account.reminderLocale
          ? locale === "sk"
            ? "Vypnúť pripomienky"
            : "Stop bag reminders"
          : locale === "sk"
            ? "Pripomenúť rozpracovanú objednávku e-mailom po 1 a 7 dňoch"
            : "Email me about unfinished orders after 1 and 7 days"}
      </button>
    </form>
  );
  if (bag !== "1" && items.length <= 1) {
    return (
      <>
        <OrderEditor
          cart={cart}
          products={products}
          item={
            items[0] ?? { id: crypto.randomUUID(), productId: products[0]?.id }
          }
        />
        {reminder}
      </>
    );
  }

  const lines = items.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
    return { item, product, quote: quoteItem(product, item) };
  });
  const first = items.find(
    (line) =>
      line.id && products.some((product) => product.id === line.productId),
  );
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
      <LiveCart
        saved={cart.content.saved}
        shared={!!cart.access}
        expires={share?.expires}
        authenticated={cart.source === "user"}
      />
      {first && !cart.access ? (
        <div className="mb-3">
          <Phone
            view={{
              cartId: cart.content.id,
              share,
              item: { id: first.id!, productId: first.productId! },
            }}
            authenticated={cart.source === "user"}
            shared={false}
            redirect={getPathname({
              locale,
              href: { pathname: "/order", query: { bag: 1 } },
            })}
          />
        </div>
      ) : (
        share && <AccessControl share={share} shared={!!cart.access} />
      )}
      {cart.access && <p className="mb-4 text-sm">{sharing("owner")}</p>}
      {reminder}
      <RemovalNotice count={lines.length} />
      {cart.content.undo && (
        <div className="mb-5">
          <Undo id={cart.content.undo.id} kind={cart.content.undo.kind} />
        </div>
      )}
      {!cart.access &&
      lines.length > 0 &&
      lines.every(({ quote, item }) => quote.ok && !item.needsConfirmation) ? (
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
