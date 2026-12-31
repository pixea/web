import { addFileToCartItemAction } from "@/shop/cart/actions";
import type { ActiveCart } from "@/db/cart";

import { uploadBody, type UploadSource } from "@/utils/upload-body";

import {
  MAX_UNAUTHENTICATED_FILE_SIZE,
  MULTIPART_THRESHOLD,
} from "@/utils/file";
import { getPhotos, ownsUpload } from "@/utils/s3";

export async function attach(
  cart: ActiveCart,
  key: string,
  id: string | null | undefined,
  size: number,
) {
  if (!id) return;
  const item = cart.content.items?.find((i) =>
    i.pendingUploads?.some((f) => f.id === id),
  );
  const pending = item?.pendingUploads?.find((f) => f.id === id);
  if (
    !pending ||
    !item?.id ||
    !item.productId ||
    (cart.access && !cart.access.resume && cart.content.share?.item !== item.id)
  )
    return;
  await addFileToCartItemAction(item.id, item.productId, {
    id,
    name: pending.name,
    s3Key: key,
    size,
    hasThumbnail: false,
  });
}

export function singlePartLimit(cart: ActiveCart) {
  return cart.source === "user" && !cart.access
    ? MULTIPART_THRESHOLD
    : MAX_UNAUTHENTICATED_FILE_SIZE;
}

export async function storeCartPhoto(
  cart: ActiveCart,
  key: string,
  staged: string | null,
  size: number,
  contentType: string,
  source: UploadSource,
) {
  if (!ownsUpload(cart, key)) return { status: 404 } as const;
  if (
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > singlePartLimit(cart) ||
    !source.body
  )
    return { status: 400 } as const;
  const object = await getPhotos().put(
    "original/" + key,
    await uploadBody(source, size),
    {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType },
    },
  );
  if (!object) return { status: 409 } as const;
  await attach(cart, key, staged, size);
  return { status: 200, etag: object.httpEtag } as const;
}
