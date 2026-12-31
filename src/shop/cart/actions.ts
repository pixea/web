"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import getDb from "@/db";
import { editCart, readCart } from "@/db/cart";
import { products, type Product } from "@/db/schema";
import {
  copyCountSchema,
  cropSchema,
  orderItemFileSchema,
  orderItemSchema,
  type OrderItemFilePayload,
  type OrderItemPayload,
  type ShoppingCart,
  type ShoppingCartItem,
} from "@/db/validation";
import { photoFit, type Crop } from "@/utils/photo-fit";
import { uploadDetails } from "@/utils/thumbnail";
import { getPhotos, ownsPhoto } from "@/utils/s3";
import { SUPPORTED_FILE_TYPES } from "@/utils/file";
import { quoteItem, resolveOptions } from "@/utils/pricing";
import { service } from "@/shop/instructions/service";
import { forgetFiles, numberFile } from "@/shop/request";
import { editorView } from "./editor";

export async function getCurrentCartItemCountAction() {
  return (await readCart())?.content.items?.length ?? 0;
}

const identifier = z.string().min(1).max(128);
const pendingFile = z.object({
  id: identifier,
  name: z.string().min(1).max(512),
});

async function activeProduct(id: string): Promise<Product> {
  const product = await getDb().query.products.findFirst({
    where: eq(products.id, identifier.parse(id)),
  });
  if (
    !product ||
    product.status !== "active" ||
    !product.pricing.formula?.trim()
  )
    throw new Error("Product unavailable");
  return product;
}

async function changeItem(
  id: string,
  productId: string,
  mutate: (
    item: ShoppingCartItem,
    product: Product,
    cart: ShoppingCart,
  ) => void,
  expectedCartId?: string,
  previousProductId = productId,
  expectedRevision?: string,
) {
  identifier.parse(id);
  const product = await activeProduct(productId);
  const cart = await editCart((cart) => {
    if (expectedRevision && expectedRevision !== cart.saved)
      throw new Error("Cart changed");
    const items = (cart.items ??= []);
    let item = items.find((entry) => entry.id === id);
    if (!item) {
      item = { id, productId };
      items.push(item);
    } else if (item.productId !== previousProductId) {
      throw new Error("Product changed");
    }
    mutate(item, product, cart);
    if (!item.pendingUploads?.length) delete item.uploadOrder;
    delete item.pricing;
    delete item.price;
    Object.assign(item, resolveOptions(product, item));
    const quote = quoteItem(product, item);
    if (quote.ok) item.price = quote.item.price;
  }, expectedCartId);
  return editorView(
    cart,
    product,
    cart.items!.find((item) => item.id === id)!,
  );
}

export async function stageUploadsAction(
  id: string,
  productId: string,
  files: { id: string; name: string }[],
  cartId: string,
) {
  const selected = z.array(pendingFile).min(1).parse(files);
  const guided = !!service();
  return changeItem(
    id,
    productId,
    (item) => {
      if (guided && !item.files?.items.length) item.needsConfirmation = true;
      const pending = (item.pendingUploads ??= []);
      const known = new Set(
        item.uploadOrder ??
          [...(item.files?.items ?? []), ...pending].map((file) => file.id),
      );
      for (const file of selected) {
        if (!known.has(file.id)) pending.push({ ...file, started: Date.now() });
        known.add(file.id);
      }
      item.uploadOrder = Array.from(known);
    },
    identifier.parse(cartId),
  );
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

  const line = cart.content.items?.find((item) => item.id === cartItemId);
  const existing = line?.files?.items.find((file) => file.s3Key === s3Key);
  // Storing the photo usually adds it already. Confirming that changes
  // nothing, so a price the customer is waiting for stays valid.
  if (
    line?.productId === productId &&
    existing?.id === id &&
    !line.pendingUploads?.some((entry) => entry.id === id)
  )
    return editorView(cart.content, await activeProduct(productId), line);
  if (
    !existing &&
    !s3Key.startsWith("gallery/") &&
    photo.uploaded.getTime() < Date.now() - 86400000
  )
    throw new Error("Upload expired");
  const file: OrderItemFilePayload = {
    id,
    name,
    size,
    s3Key,
    pieces: 1,
    ...(existing
      ? { hasThumbnail: existing.hasThumbnail, metadata: existing.metadata }
      : await uploadDetails(photo, cart.source === "user" && !cart.access)),
  };

  return changeItem(
    cartItemId,
    productId,
    (item, product, cart) => {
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
        if (item.replacementCopies?.length) {
          const position = order?.indexOf(file.id) ?? files.items.length;
          file.pieces = item.replacementCopies[position] ?? files.pieces ?? 1;
        }
        if (order) {
          const index = new Map(order.map((key, i) => [key, i]));
          const next = files.items.findIndex(
            (entry) => index.get(entry.id)! > index.get(file.id)!,
          );
          files.items.splice(next < 0 ? files.items.length : next, 0, file);
        } else files.items.push(file);
        numberFile(cart, cartItemId, file);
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
  cartId?: string,
) {
  return changeItem(
    cartItemId,
    productId,
    (item, _, cart) => {
      if (item.files)
        item.files.items = item.files.items.filter(
          (file) => file.id !== fileId,
        );
      item.uploadOrder = item.uploadOrder?.filter((id) => id !== fileId);
      item.pendingUploads = item.pendingUploads?.filter(
        (file) => file.id !== fileId,
      );
      forgetFiles(cart, [fileId]);
    },
    cartId,
  );
}

export async function saveCartItemConfigurationAction(
  cartItemId: string,
  productId: string,
  input: OrderItemPayload["configuration"][0],
  cartId?: string,
) {
  const configuration =
    orderItemSchema.shape.configuration.element.parse(input);
  return changeItem(
    cartItemId,
    productId,
    (item, product) => {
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
    },
    cartId,
  );
}

export async function saveCartItemSizeAction(
  cartItemId: string,
  productId: string,
  input: OrderItemPayload["size"],
  cartId?: string,
) {
  const size = orderItemSchema.shape.size.parse(input);
  return changeItem(
    cartItemId,
    productId,
    (item, product) => {
      if (
        !product.size.options.some(
          ({ dimensions }) => dimensions.join() === size.dimensions.join(),
        )
      )
        throw new Error("Unknown size");
      item.size = size;
    },
    cartId,
  );
}

export async function savePiecesAction(
  cartItemId: string,
  productId: string,
  pieces: number,
  fileId?: string,
  cartId?: string,
) {
  copyCountSchema.parse(pieces);
  return changeItem(
    cartItemId,
    productId,
    (item, product) => {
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
    },
    cartId,
  );
}

export async function switchProductAction(
  id: string,
  from: string,
  productId: string,
  cartId: string,
) {
  return changeItem(
    id,
    productId,
    (item) => {
      item.productId = productId;
      delete item.configuration;
      delete item.size;
    },
    cartId,
    from,
  );
}

export async function removeCartItemAction(cartItemId: string) {
  await editCart((cart) => {
    const removed = cart.items?.find((item) => item.id === cartItemId);
    cart.items = cart.items?.filter((item) => item !== removed);
    forgetFiles(cart, removed?.files?.items.map((file) => file.id) ?? []);
  });
}

/** Takes one numbered file out of the whole order. */
export async function removeNumberedFileAction(id: string) {
  identifier.parse(id);
  const cart = await editCart((cart) => {
    for (const item of cart.items ?? [])
      if (item.files && cart.request?.items.includes(item.id!)) {
        const left = item.files.items.filter((file) => file.id !== id);
        if (left.length !== item.files.items.length) {
          item.files.items = left;
          delete item.price;
        }
      }
    cart.items = cart.items?.filter(
      (item) =>
        item.files?.items.length ||
        item.pendingUploads?.length ||
        !cart.request?.items.includes(item.id!),
    );
    forgetFiles(cart, [id]);
  });
  return cart.saved;
}

export async function saveCropAction(
  id: string,
  productId: string,
  cartId: string,
  saved: string,
  fileId: string,
  position: Crop,
) {
  const crop = cropSchema.parse(position);
  return changeItem(
    id,
    productId,
    (item, product) => {
      const file = item.files?.items.find((entry) => entry.id === fileId);
      const size = resolveOptions(product, item).size;
      const fit = size && photoFit(file?.metadata, size.dimensions);
      if (
        !file ||
        !fit ||
        !(fit.trimX || fit.trimY) ||
        product.files.piecePerFile === false
      )
        throw new Error("Crop unavailable");
      if (!fit.trimX) crop.x = 50;
      if (!fit.trimY) crop.y = 50;
      if (crop.x === 50 && crop.y === 50) delete file.crop;
      else file.crop = crop;
    },
    identifier.parse(cartId),
    productId,
    identifier.parse(saved),
  );
}
