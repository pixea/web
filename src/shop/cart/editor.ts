import { galleryPricing } from "@/studios/rates";
import { reduction } from "@/shop/customer-prices";
import type { StudioPrice } from "@/shop/studio-pricing";
import { editorPhoto } from "@/utils/photo-fit";
import getDb from "@/db";
import { auth } from "@/auth";
import { hasSharedCart } from "@/db/cart";
import { customerPrices, agreementLine } from "@/shop/customer-prices";
import { listPrintProducts } from "@/shop/print-products";
import type { Product } from "@/db/schema";
import type { ShoppingCartItem, ShoppingCart } from "@/db/validation";
import type { Locales } from "@/i18n/locales";
import { pricePerPrint, quoteItem, resolveOptions } from "@/utils/pricing";

export async function activeProducts(locale: Locales) {
  return listPrintProducts(getDb(), locale);
}

export function printOptions(product: Product) {
  return {
    id: product.id,
    name: product.name,
    image: product.image,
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

// Keep rounding consistent across multiple print lines from the same studio.
export function studioLine(
  product: Product,
  item: ShoppingCartItem,
  items: ShoppingCartItem[],
  cents: number,
  prices: StudioPrice[],
  catalog: Product[],
) {
  const rate = prices.find((p) => p.item === item.id);
  if (rate?.mode !== "client") return { cents, percent: undefined };
  const ids = new Set(
    prices.filter((p) => p.owner === rate.owner).map((p) => p.item),
  );
  let prior = 0;
  for (const entry of items) {
    if (entry.id === item.id) break;
    if (!entry.id || !ids.has(entry.id)) continue;
    const q = quoteItem(
      entry.productId === product.id
        ? product
        : catalog.find((p) => p.id === entry.productId),
      entry,
    );
    if (q.ok) prior += q.cents;
  }
  return {
    cents: cents - reduction(cents, rate.percent, prior),
    percent: rate.percent,
  };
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
  const items = (cart.items ?? []).map((entry) =>
    entry.id === item.id ? draft : entry,
  );
  if (!items.includes(draft)) items.push(draft);
  const { prices } = await galleryPricing(items);
  const rate = prices.length ? undefined : await accountRate(product.id);
  const studio =
    quote.ok && prices.length
      ? studioLine(
          product,
          draft,
          items,
          quote.cents,
          prices,
          prices.length > 1 ? await getDb().query.products.findMany() : [],
        )
      : undefined;
  const percent = studio?.percent ?? rate;
  const cents =
    studio?.cents ??
    (quote.ok && rate
      ? agreementLine(product, item, items, quote.cents, rate)
      : quote.ok
        ? quote.cents
        : null);
  return {
    saved: cart.saved,
    cartId: cart.id,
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
