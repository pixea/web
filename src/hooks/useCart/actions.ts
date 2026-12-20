"use server";

import { inspectUpload } from "@/shop/attach";
import {
  choicesSchema,
  copies,
  orderItemSchema,
  type Choices,
} from "@/db/validation";
import getDb from "@/db";
import { editCart, readCart } from "@/db/cart";
import { products } from "@/db/schema";
import type {
  OrderItemFilePayload,
  OrderItemPayload,
  ShoppingCartItem,
} from "@/db/validation";
import { calculateItemPrice } from "@/utils/pricing";
import { configure } from "@/shop/pricing";
import { normalize } from "@/shop/bag";
import { and, eq } from "drizzle-orm";

export async function getCurrentCartItemCountAction() {
  return (await readCart())?.content.items?.length ?? 0;
}

async function changeItem(
  id: string,
  productId: string | undefined,
  mutate: (item: ShoppingCartItem) => void,
  expectedCartId?: string,
  expectedUploadId?: string,
) {
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))
    throw new Error("Invalid line");
  const product = productId
    ? await getDb().query.products.findFirst({
        where: and(eq(products.id, productId), eq(products.status, "active")),
      })
    : undefined;
  if (productId && !product) throw new Error("Unknown product");
  await editCart(
    (cart) => {
      const items = (cart.items ??= []);
      let item = items.find((entry) => entry.id === id);
      const creating = !item;
      if (!item) {
        if (!productId) throw new Error("Missing product");
        item = { id, productId };
        items.push(item);
      }
      mutate(item);
      item.revision = (item.revision ?? 0) + 1;
      if (product && product.id === item.productId) {
        if (creating && item.files?.items.length) {
          // Keep the defaults seen at upload even if the shop later changes them.
          const { size, configuration } = configure(product, normalize(item));
          Object.assign(item, { size, configuration });
        }
        delete item.pricing;
        item.price = calculateItemPrice(product, item);
      } else delete item.price;
    },
    expectedCartId,
    expectedUploadId,
  );
}

export async function addFileToCartItemAction(
  cartItemId: string,
  productId: string,
  file: OrderItemFilePayload,
  defaults?: Pick<Choices, "size" | "configuration">,
) {
  const options =
    defaults &&
    choicesSchema.pick({ size: true, configuration: true }).parse(defaults);
  const { cart, file: verified, metadata } = await inspectUpload(file);
  return changeItem(
    cartItemId,
    productId,
    (item) => {
      if (item.source) throw new Error("Add uploads as a separate item");
      if (item.productId !== productId) throw new Error("Product changed");
      if (!item.files && options) Object.assign(item, options);
      const files = (item.files ??= { pieces: verified.pieces, items: [] });
      if (!files.items.some((entry) => entry.id === file.id)) {
        if (files.items.length >= 500) throw new Error("Too many files");
        files.items.push({ ...verified, metadata });
      }
    },
    cart.content.id,
    cart.content.uploadId ?? cart.content.id,
  );
}

export async function removeFileFromCartItemAction(
  cartItemId: string,
  fileId: string,
) {
  return changeItem(cartItemId, undefined, (item) => {
    if (item.files)
      item.files.items = item.files.items.filter((file) => file.id !== fileId);
  });
}

export async function saveCartItemConfigurationAction(
  cartItemId: string,
  productId: string,
  configuration: OrderItemPayload["configuration"][0],
) {
  return changeItem(cartItemId, productId, (item) => {
    configuration =
      orderItemSchema.shape.configuration.element.parse(configuration);
    const entries = (item.configuration ??= []);
    const index = entries.findIndex((entry) => entry.id === configuration.id);
    if (index < 0) entries.push(configuration);
    else entries[index] = configuration;
  });
}

export async function saveCartItemSizeAction(
  cartItemId: string,
  productId: string,
  size: OrderItemPayload["size"],
) {
  return changeItem(cartItemId, productId, (item) => {
    item.size = orderItemSchema.shape.size.parse(size);
  });
}

export async function savePiecesAction(
  cartItemId: string,
  productId: string,
  pieces: OrderItemPayload["files"]["pieces"],
) {
  return changeItem(cartItemId, productId, (item) => {
    item.files ??= { pieces: 1, items: [] };
    item.files.pieces = copies.parse(pieces);
    for (const file of item.files.items) file.pieces = item.files.pieces;
  });
}

export async function removeCartItemAction(cartItemId: string) {
  await editCart((cart) => {
    cart.items = cart.items?.filter((item) => item.id !== cartItemId);
  });
}
