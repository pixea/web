"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import getDb from "@/db";
import { editCart, readCart } from "@/db/cart";
import { products, type Product } from "@/db/schema";
import {
  copyCountSchema,
  orderItemFileSchema,
  orderItemSchema,
  type OrderItemFilePayload,
  type OrderItemPayload,
  type ShoppingCartItem,
} from "@/db/validation";
import { createThumbnail } from "@/utils/thumbnail";
import { getPhotos, ownsPhoto } from "@/utils/s3";
import { SUPPORTED_FILE_TYPES } from "@/utils/file";
import { quoteItem, resolveOptions } from "@/utils/pricing";
import { editorView } from "./editor";
import { phoneLink } from "@/db/phone";

export async function getCurrentCartItemCountAction() {
  return (await readCart())?.content.items?.length ?? 0;
}

const identifier = z.string().min(1).max(128);
const pendingFile = z.object({
  id: identifier,
  name: z.string().min(1).max(512),
});

async function changeItem(
  id: string,
  productId: string,
  mutate: (item: ShoppingCartItem, product: Product) => void,
  expectedCartId?: string,
  previousProductId = productId,
) {
  identifier.parse(id);
  const product = await getDb().query.products.findFirst({
    where: eq(products.id, identifier.parse(productId)),
  });
  if (
    !product ||
    product.status !== "active" ||
    !product.pricing.formula?.trim()
  )
    throw new Error("Product unavailable");
  const cart = await editCart((cart) => {
    const items = (cart.items ??= []);
    let item = items.find((entry) => entry.id === id);
    if (!item) {
      item = { id, productId };
      items.push(item);
    } else if (item.productId !== previousProductId) {
      throw new Error("Product changed");
    }
    mutate(item, product);
    if (!item.pendingUploads?.length) delete item.uploadOrder;
    delete item.pricing;
    delete item.price;
    Object.assign(item, resolveOptions(product, item));
    const quote = quoteItem(product, item);
    if (quote.ok) item.price = quote.item.price;
  }, expectedCartId);
  return editorView(
    cart.saved,
    product,
    cart.items!.find((item) => item.id === id)!,
  );
}

export async function stageUploadsAction(
  id: string,
  productId: string,
  files: { id: string; name: string }[],
) {
  const selected = z.array(pendingFile).min(1).parse(files);
  return changeItem(id, productId, (item) => {
    const pending = (item.pendingUploads ??= []);
    const known = new Set(
      item.uploadOrder ??
        [...(item.files?.items ?? []), ...pending].map((file) => file.id),
    );
    for (const file of selected) {
      if (!known.has(file.id)) pending.push(file);
      known.add(file.id);
    }
    item.uploadOrder = Array.from(known);
  });
}

export async function addFileToCartItemAction(
  cartItemId: string,
  productId: string,
  input: OrderItemFilePayload,
) {
  const { id, name, size, s3Key } = orderItemFileSchema
    .extend(pendingFile.shape)
    .parse(input);
  const cart = await readCart();
  if (!cart || !ownsPhoto(cart, s3Key)) throw new Error("Unknown photo");
  const photo = await getPhotos().head("original/" + s3Key);
  if (!photo || !size || photo.size !== size)
    throw new Error("Photo missing or incomplete");
  if (
    !photo.httpMetadata?.contentType?.startsWith("image/") &&
    !SUPPORTED_FILE_TYPES.some(
      (format) => format.startsWith(".") && name.toLowerCase().endsWith(format),
    )
  )
    throw new Error("Unsupported file");

  const existing = cart.content.items
    ?.find((item) => item.id === cartItemId)
    ?.files?.items.find((file) => file.s3Key === s3Key);
  const file: OrderItemFilePayload = {
    id,
    name,
    size,
    s3Key,
    hasThumbnail: false,
    pieces: 1,
  };
  if (!existing) {
    try {
      file.metadata = await createThumbnail(file, cart.source === "user");
      file.hasThumbnail = true;
    } catch {
      // Originals without a preview remain available for printing.
    }
  }

  return changeItem(
    cartItemId,
    productId,
    (item, product) => {
      const files = (item.files ??= { pieces: 1, items: [] });
      const attached = files.items.find(
        (entry) => entry.id === id || entry.s3Key === s3Key,
      );
      if (attached && (attached.id !== id || attached.s3Key !== s3Key))
        throw new Error("Photo already attached");
      if (!attached) {
        if (
          item.pendingUploads &&
          !item.pendingUploads.some((entry) => entry.id === id)
        )
          throw new Error("Upload was removed");
        if (files.items.length >= (product.files.max ?? Infinity))
          throw new Error("Too many photos");
        const order = item.uploadOrder;
        if (order) {
          const index = new Map(order.map((key, i) => [key, i]));
          const next = files.items.findIndex(
            (entry) => index.get(entry.id)! > index.get(file.id)!,
          );
          files.items.splice(next < 0 ? files.items.length : next, 0, file);
        } else files.items.push(file);
      }
      item.pendingUploads = item.pendingUploads?.filter(
        (entry) => entry.id !== id,
      );
    },
    cart.content.id,
  );
}

export async function removeFileFromCartItemAction(
  cartItemId: string,
  productId: string,
  fileId: string,
) {
  return changeItem(cartItemId, productId, (item) => {
    if (item.files)
      item.files.items = item.files.items.filter((file) => file.id !== fileId);
    item.uploadOrder = item.uploadOrder?.filter((id) => id !== fileId);
    item.pendingUploads = item.pendingUploads?.filter(
      (file) => file.id !== fileId,
    );
  });
}

export async function saveCartItemConfigurationAction(
  cartItemId: string,
  productId: string,
  input: OrderItemPayload["configuration"][0],
) {
  const configuration =
    orderItemSchema.shape.configuration.element.parse(input);
  return changeItem(cartItemId, productId, (item, product) => {
    const option = product.configuration.find(
      (entry) => entry.id === configuration.id,
    );
    if (
      !option ||
      (configuration.value &&
        option.type === "radio-card" &&
        !option.options.some(({ id }) => id === configuration.value))
    )
      throw new Error("Unknown option");
    const entries = (item.configuration ??= []);
    const index = entries.findIndex((entry) => entry.id === configuration.id);
    if (index < 0) entries.push(configuration);
    else entries[index] = configuration;
  });
}

export async function saveCartItemSizeAction(
  cartItemId: string,
  productId: string,
  input: OrderItemPayload["size"],
) {
  const size = orderItemSchema.shape.size.parse(input);
  return changeItem(cartItemId, productId, (item, product) => {
    if (
      !product.size.options.some(
        ({ dimensions }) => dimensions.join() === size.dimensions.join(),
      )
    )
      throw new Error("Unknown size");
    item.size = size;
  });
}

export async function savePiecesAction(
  cartItemId: string,
  productId: string,
  pieces: number,
  fileId?: string,
) {
  copyCountSchema.parse(pieces);
  return changeItem(cartItemId, productId, (item, product) => {
    const files = (item.files ??= { pieces: 1, items: [] });
    if (fileId !== undefined) {
      const file = files.items.find((entry) => entry.id === fileId);
      if (!file || product.files.piecePerFile === false)
        throw new Error("Unknown photo");
      file.pieces = pieces;
    } else {
      files.pieces = pieces;
      if (product.files.piecePerFile !== false)
        for (const file of files.items) file.pieces = pieces;
    }
  });
}

export async function switchProductAction(
  id: string,
  from: string,
  productId: string,
) {
  return changeItem(
    id,
    productId,
    (item) => {
      item.productId = productId;
      delete item.phone;
      delete item.configuration;
      delete item.size;
    },
    undefined,
    from,
  );
}

export async function removeCartItemAction(cartItemId: string) {
  await editCart((cart) => {
    cart.items = cart.items?.filter((item) => item.id !== cartItemId);
  });
}

export async function startPhoneAction(id: string, productId: string) {
  const cart = await readCart();
  if (!cart) throw new Error("Missing order");
  const { token, session } = await phoneLink(cart);
  const view = await changeItem(
    id,
    productId,
    (item) => {
      item.phone = session;
    },
    cart.content.id,
  );
  return { token, view };
}

export async function stopPhoneAction(
  id: string,
  productId: string,
  session: string,
) {
  const cart = await editCart((current) => {
    const item = current.items?.find((line) => line.id === id);
    if (!item || item.productId !== productId || item.phone?.id !== session)
      throw new Error("Phone changed");
    delete item.phone;
    if (!item.files?.items.length && !item.pendingUploads?.length)
      current.items = current.items?.filter((line) => line !== item);
  });
  const product = await getDb().query.products.findFirst({
    where: eq(products.id, productId),
  });
  if (!product) throw new Error("Product unavailable");
  return editorView(
    cart.saved,
    product,
    cart.items?.find((line) => line.id === id) ?? { id, productId },
  );
}

export async function phoneUpdatesAction(
  id: string,
  productId: string,
  saved: string,
) {
  const cart = (await readCart())?.content;
  const item = cart?.items?.find((line) => line.id === id);
  if (!cart || !item || item.productId !== productId) return null;
  if (item.phone && item.phone.expires <= Date.now())
    return stopPhoneAction(id, productId, item.phone.id);
  if (cart.saved === saved) return;
  const product = await getDb().query.products.findFirst({
    where: eq(products.id, productId),
  });
  if (!product || product.status !== "active") return null;
  return editorView(cart.saved, product, item);
}
