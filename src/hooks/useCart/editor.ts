import { asc, eq } from "drizzle-orm";
import { editorPhoto } from "@/utils/photo-fit";
import getDb from "@/db";
import { auth } from "@/auth";
import { hasSharedCart } from "@/db/cart";
import { customerPrices, agreementLine } from "@/shop/customer-prices";
import { hasListing } from "@/lib/catalog";
import { products, type Product } from "@/db/schema";
import type { ShoppingCartItem, ShoppingCart } from "@/db/validation";
import type { Locales } from "@/i18n/locales";
import { pricePerPrint, quoteItem, resolveOptions } from "@/utils/pricing";

export async function activeProducts(locale: Locales) {
  const rows = await getDb()
    .select()
    .from(products)
    .where(eq(products.status, "active"))
    .orderBy(asc(products.created), asc(products.id));
  return rows.filter(
    (product) =>
      hasListing(product, locale) &&
      product.pricing.formula?.trim() &&
      product.size.options?.length &&
      product.size.options.every(
        (size) =>
          size.dimensions?.length === 2 &&
          size.dimensions.every((n) => Number.isFinite(n) && n > 0),
      ),
  );
}

export function printOptions(product: Product) {
  return {
    id: product.id,
    name: product.name,
    files: product.files,
    size: product.size,
    configuration: product.configuration.map((option) =>
      option.type === "textarea"
        ? option
        : {
            ...option,
            options: option.options.map(({ id, name, description }) => ({
              id,
              name,
              description,
            })),
          },
    ),
  };
}

export type PrintOptions = ReturnType<typeof printOptions>;

export async function accountRate(productId: string) {
  const user = (await auth())?.user;
  if (!user?.verified || !user.id || (await hasSharedCart())) return;
  const [price] = await customerPrices(getDb().$client, user.id, [
    { productId },
  ]);
  return price?.percent;
}

export async function editorView(
  cart: ShoppingCart,
  product: Product,
  item: ShoppingCartItem,
) {
  const { size, configuration } = resolveOptions(product, item);
  const draft = {
    id: item.id!,
    comment: item.comment,
    needsConfirmation: item.needsConfirmation,
    uploadOrder: item.uploadOrder,
    productId: product.id,
    files: item.files ?? { pieces: 1, items: [] },
    size,
    configuration,
    pendingUploads: item.pendingUploads ?? [],
  };
  const quote = quoteItem(product, {
    ...draft,
    pendingUploads: [],
  });
  const percent = await accountRate(product.id);
  const cents =
    quote.ok && percent
      ? agreementLine(product, item, cart.items ?? [], quote.cents, percent)
      : quote.ok
        ? quote.cents
        : null;
  return {
    saved: cart.saved,
    cartId: cart.id,
    stored: !!cart.items?.some((line) => line.id === item.id),
    share: shareView(cart),
    item: {
      ...draft,
      files: { ...draft.files, items: draft.files.items.map(editorPhoto) },
    },
    cents,
    percent: quote.ok && cents !== quote.cents ? percent : undefined,
    error: quote.ok ? null : quote.error,
    each: Object.fromEntries(
      product.size.options.map(({ dimensions }) => {
        const each = pricePerPrint(product, dimensions, configuration);
        const net = each && percent ? (each * (100 - percent)) / 100 : each;
        return [dimensions.join("x"), Number.isInteger(net) ? net : null];
      }),
    ),
  };
}

export type EditorView = Awaited<ReturnType<typeof editorView>>;

export function shareView(cart: ShoppingCart) {
  const grant = cart.share;
  return grant && grant.expires > Date.now()
    ? { id: grant.id, expires: grant.expires, joined: !!grant.device }
    : undefined;
}
