"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { editCart, readCart } from "@/db/cart";
import { agreementLine } from "@/shop/customer-prices";
import { galleryPricing } from "@/studios/rates";
import { activeProducts, editorView, accountRate, studioLine } from "./editor";
import {
  orderPlan,
  prepareOrder,
  type OrderPlan,
} from "@/shop/instructions/plan";
import { requestLimit } from "@/shop/instructions/check";
import { options, digest, quoteCart } from "@/shop/orders";
import { planned, scope } from "@/shop/request";
import { quoteItem } from "@/utils/pricing";
import type { Locales } from "@/i18n/locales";

/** Prices an interpreted order and, once told to, puts its items in the bag.
 *  They still wait there for the customer to check them. */
export async function suggest(
  input: {
    /** New files. Without it, the request is about the order so far. */
    draft?: string;
    saved: string;
    text: string;
    order: OrderPlan;
    /** Starts the description over instead of adding to it. */
    replace?: boolean;
  },
  /** Applies at once, or only if the offer the customer saw still holds. */
  apply?: true | { token: string },
) {
  const { draft, saved, text, order, replace } = z
    .object({
      draft: z.string().max(128).optional(),
      saved: z.string(),
      text: z.string().max(requestLimit),
      order: orderPlan,
      replace: z.boolean().optional(),
    })
    .parse(input);
  const active = await readCart();
  if (!active || active.content.saved !== saved)
    return { error: "changed" as const };
  const { content } = active;
  const source = scope(content, draft);
  if (!source) return { error: "changed" as const };
  const locale = (await getLocale()) as Locales;
  const catalog = await activeProducts(locale);
  const result = prepareOrder(catalog, source, order);
  if (!result) return { error: "unsupported" as const };
  const replaced = new Set(source.lines.map((line) => line.id));
  const at = Math.max(
    0,
    content.items!.findIndex((line) => replaced.has(line.id)),
  );
  const items = content.items!.filter((line) => !replaced.has(line.id));
  items.splice(
    at,
    0,
    ...result.lines.map(({ quote }) => ({
      ...quote.item,
      needsConfirmation: true,
    })),
  );
  const { prices } = await galleryPricing(items);
  const rates = new Map<string, number | undefined>();
  for (const { product } of result.lines)
    if (!prices.length && !rates.has(product.id))
      rates.set(product.id, await accountRate(product.id));
  const numbers = new Map(source.files.map((file) => [file.id, file.number]));
  const lines = result.lines.map(({ product, quote, soft }) => {
    const percent = rates.get(product.id);
    const { item } = quote;
    return {
      name: product.name[locale],
      size: item.size.dimensions,
      options: options(product, item, locale),
      cents: prices.length
        ? studioLine(product, item, items, quote.cents, prices, catalog).cents
        : percent
          ? agreementLine(product, item, items, quote.cents, percent)
          : quote.cents,
      quantity: quote.quantity,
      soft,
      perPhoto: quote.perPhoto,
      numbers: item.files.items.map((file) => numbers.get(file.id)!),
    };
  });
  const cents = lines.reduce((sum, line) => sum + line.cents, 0);
  // New ids are random, so the token covers what the customer sees.
  const token = digest([saved, order, lines]);
  if (!apply) return { lines, cents, token, applied: false };
  if (apply !== true && apply.token !== token)
    return { error: "changed" as const };
  await editCart((cart) => {
    if (cart.saved !== saved) throw Error("Cart changed");
    const { request } = cart;
    cart.items = items;
    cart.request = {
      text:
        replace || !request?.text
          ? text
          : (request.text + "\n" + text).slice(-requestLimit),
      files: source.draft
        ? [
            ...(request?.files ?? []),
            ...source.files.map(({ crop, pieces, ...file }) => {
              void crop;
              void pieces;
              return file;
            }),
          ]
        : source.files,
      items: [
        ...(request?.items ?? []).filter((id) => !replaced.has(id)),
        ...result.lines.map(({ quote }) => quote.item.id),
      ],
    };
  }, content.id);
  return { lines, cents, token, applied: true };
}
export type Suggestion = Extract<
  Awaited<ReturnType<typeof suggest>>,
  { token: string }
>;

/** The customer has checked every item and its price. */
export async function confirmOrder(saved: string, subtotal: number) {
  const active = await readCart();
  const quote = active && (await quoteCart(active));
  if (!quote || active.content.saved !== saved || quote.subtotal !== subtotal)
    throw Error("Order changed");
  if (!active.content.items!.some((item) => item.needsConfirmation)) return;
  await editCart((cart) => {
    if (cart.saved !== saved) throw Error("Order changed");
    for (const item of cart.items!) {
      if (!item.needsConfirmation) continue;
      // Anything never described still has to be opened and set.
      if (!planned(cart, item.id)) throw Error("Item not checked");
      delete item.needsConfirmation;
    }
  }, active.content.id);
}

export async function saveNote(
  cartId: string,
  id: string,
  previous: string,
  text: string,
) {
  const note = z.string().max(3000).parse(text);
  const locale = (await getLocale()) as Locales;
  const products = await activeProducts(locale);
  const cart = await editCart((cart) => {
    const item = cart.items?.find((i) => i.id === id);
    if (
      !item ||
      !products.some((p) => p.id === item.productId) ||
      (item.comment ?? "") !== previous
    )
      throw Error("Item changed");
    if (note.trim()) item.comment = note;
    else delete item.comment;
    item.needsConfirmation = true;
  }, cartId);
  const item = cart.items!.find((i) => i.id === id)!;
  return editorView(cart, products.find((p) => p.id === item.productId)!, item);
}

export async function confirmSettings(
  id: string,
  saved: string,
  cents: number,
) {
  const locale = (await getLocale()) as Locales;
  const products = await activeProducts(locale);
  const active = await readCart();
  const productId = active?.content.items?.find(
    (item) => item.id === id,
  )?.productId;
  const product = products.find((product) => product.id === productId);
  if (!product) throw Error("Product unavailable");
  const percent = await accountRate(product.id);
  await editCart((cart) => {
    const item = cart.items?.find((i) => i.id === id);
    if (!item || cart.saved !== saved) throw Error("Item changed");
    const quote = quoteItem(product, item);
    if (
      !quote.ok ||
      (percent
        ? agreementLine(product, item, cart.items ?? [], quote.cents, percent)
        : quote.cents) !== cents
    )
      throw Error("Price changed");
    delete item.needsConfirmation;
  });
}
