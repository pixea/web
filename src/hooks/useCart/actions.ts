"use server";

import { auth } from "@/auth";
import getDb from "@/db";
import { editCart, readCart, startCart } from "@/db/cart";
import { products } from "@/db/schema";
import type {
  OrderItemFilePayload,
  OrderItemPayload,
  ShoppingCartItem,
} from "@/db/validation";
import { createThumbnail } from "@/utils/thumbnail";
import { getPhotos, ownsPhoto } from "@/utils/s3";
import { calculateItemPrice } from "@/utils/pricing";
import { eq } from "drizzle-orm";

export async function getCurrentCartItemCountAction() {
  return (await readCart())?.content.items?.length ?? 0;
}

export async function getCurrentCartContentAction() {
  return (await readCart()) ?? startCart();
}

async function changeItem(
  id: string,
  productId: string | undefined,
  mutate: (item: ShoppingCartItem) => void,
  expectedCartId?: string
) {
  return editCart(async (cart) => {
    const items = (cart.items ??= []);
    let item = items.find((entry) => entry.id === id);
    if (!item) {
      if (!productId) return;
      item = { id, productId };
      items.push(item);
    }
    mutate(item);
    if (!item.productId) return;
    const product = await getDb().query.products.findFirst({
      where: eq(products.id, item.productId),
    });
    if (product) {
      item.pricing = { formula: product.pricing?.formula };
      item.price = calculateItemPrice(product, item);
    }
  }, expectedCartId);
}

export async function addFileToCartItemAction(
  cartItemId: string,
  productId: string,
  file: OrderItemFilePayload
) {
  const cart = await readCart();
  if (!cart || !ownsPhoto(cart, file.s3Key)) throw new Error("Unknown photo");
  const photo = await getPhotos().head("original/" + file.s3Key);
  if (!photo || photo.size !== file.size)
    throw new Error("Photo missing or incomplete");
  let metadata: Record<string, unknown> | undefined;
  try {
    metadata = await createThumbnail(file, !!(await auth())?.user?.id);
  } catch {
    // Print-ready formats may have no browser or Images preview.
    console.warn("Thumbnail unavailable for uploaded photo");
  }
  return changeItem(
    cartItemId,
    productId,
    (item) => {
      const files = (item.files ??= { pieces: 1, items: [] });
      if (!files.items.some((entry) => entry.id === file.id)) {
        files.items.push({ ...file, metadata, hasThumbnail: !!metadata });
      }
    },
    cart.content.id
  );
}

export async function removeFileFromCartItemAction(
  cartItemId: string,
  fileId: string
) {
  return changeItem(cartItemId, undefined, (item) => {
    if (item.files)
      item.files.items = item.files.items.filter((file) => file.id !== fileId);
  });
}

export async function saveCartItemConfigurationAction(
  cartItemId: string,
  productId: string,
  configuration: OrderItemPayload["configuration"][0]
) {
  return changeItem(cartItemId, productId, (item) => {
    const entries = (item.configuration ??= []);
    const index = entries.findIndex((entry) => entry.id === configuration.id);
    if (index < 0) entries.push(configuration);
    else entries[index] = configuration;
  });
}

export async function saveCartItemSizeAction(
  cartItemId: string,
  productId: string,
  size: OrderItemPayload["size"]
) {
  return changeItem(cartItemId, productId, (item) => {
    item.size = size;
  });
}

export async function savePiecesAction(
  cartItemId: string,
  productId: string,
  pieces: OrderItemPayload["files"]["pieces"]
) {
  return changeItem(cartItemId, productId, (item) => {
    item.files ??= { pieces: 1, items: [] };
    item.files.pieces = pieces;
  });
}

export async function removeCartItemAction(cartItemId: string) {
  return editCart((cart) => {
    cart.items = cart.items?.filter((item) => item.id !== cartItemId);
  });
}
