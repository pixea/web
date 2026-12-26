"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { editCart, readCart } from "@/db/cart";
import { activeProducts, editorView } from "./editor";
import { plan, prepare, type Plan } from "@/shop/instructions/plan";
import { options, digest } from "@/shop/orders";
import { quoteItem } from "@/utils/pricing";
import type { Locales } from "@/i18n/locales";

export async function suggest(
  id: string,
  saved: string,
  input: Plan,
  confirmation?: string,
) {
  const active = await readCart();
  const item = active?.content.items?.find((i) => i.id === id);
  const choice = plan.safeParse(input);
  if (!active || active.content.saved !== saved || !item || !choice.success)
    return null;
  const locale = (await getLocale()) as Locales;
  const products = await activeProducts(locale);
  const product = products.find((p) => p.id === choice.data.product);
  if (!product) return null;
  const result = prepare(product, item, choice.data);
  if (!result) return null;
  const { quote, soft } = result;
  const info = {
    name: product.name[locale],
    size: quote.item.size.dimensions,
    options: options(product, quote.item, locale),
    cents: quote.cents,
    quantity: quote.quantity,
    soft,
    perPhoto: quote.perPhoto,
  };
  const token = digest([saved, quote.item, info]);
  if (!confirmation) return { ...info, token, view: undefined };
  if (confirmation !== token) return null;
  const content = await editCart((cart) => {
    if (cart.saved !== saved) throw Error("Cart changed");
    const index = cart.items!.findIndex((i) => i.id === id);
    if (index < 0) throw Error("Unknown item");
    cart.items![index] = { ...quote.item, needsConfirmation: true };
  }, active.content.id);
  return {
    ...info,
    token,
    view: editorView(
      content,
      product,
      content.items!.find((i) => i.id === id)!,
    ),
  };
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
  await editCart((cart) => {
    const item = cart.items?.find((i) => i.id === id);
    if (!item || cart.saved !== saved) throw Error("Item changed");
    const quote = quoteItem(
      products.find((p) => p.id === item.productId),
      item,
    );
    if (!quote.ok || quote.cents !== cents) throw Error("Price changed");
    delete item.needsConfirmation;
  });
}
