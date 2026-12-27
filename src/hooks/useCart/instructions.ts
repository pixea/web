"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { editCart, readCart } from "@/db/cart";
import { agreementLine } from "@/shop/customer-prices";
import { activeProducts, editorView, accountRate } from "./editor";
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
  const percent = await accountRate(product.id);
  const info = {
    name: product.name[locale],
    size: quote.item.size.dimensions,
    options: options(product, quote.item, locale),
    cents: percent
      ? agreementLine(
          product,
          quote.item,
          active.content.items ?? [],
          quote.cents,
          percent,
        )
      : quote.cents,
    quantity: quote.quantity,
    soft,
    perPhoto: quote.perPhoto,
  };
  const token = digest([saved, quote.item, info]);
  if (!confirmation) return { ...info, token, applied: false };
  if (confirmation !== token) return null;
  await editCart((cart) => {
    if (cart.saved !== saved) throw Error("Cart changed");
    const index = cart.items!.findIndex((i) => i.id === id);
    if (index < 0) throw Error("Unknown item");
    cart.items![index] = quote.item;
  }, active.content.id);
  return { ...info, token, applied: true };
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
