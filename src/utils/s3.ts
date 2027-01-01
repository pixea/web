import { createHash } from "node:crypto";
import { uuidV4 } from "@/utils/uuid";
import type { ActiveCart } from "@/db/cart";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export function getPhotos() {
  return getCloudflareContext().env.PHOTOS;
}

export function photoPrefix(cart: ActiveCart) {
  // Never expose the bearer cookie for a guest cart in a photo URL.
  const owner = cart.source === "user" ? cart.userId : "guest";
  return (
    createHash("sha256")
      .update(owner + "/" + cart.content.id)
      .digest("hex") + "/"
  );
}

export function ownsUpload(cart: ActiveCart, key: string) {
  const prefix = photoPrefix(cart);
  return (
    typeof key === "string" &&
    key.startsWith(prefix) &&
    uuidV4.test(key.slice(prefix.length))
  );
}

/** In an item, or numbered in the order without being printed. */
function holdsPhoto({ content }: ActiveCart, key: string) {
  return (
    content.items?.some((line) =>
      line.files?.items.some((photo) => photo.s3Key === key),
    ) === true ||
    content.request?.files.some((photo) => photo.s3Key === key) === true
  );
}

export function canViewPhoto(cart: ActiveCart, key: string) {
  return cart.access ? holdsPhoto(cart, key) : ownsPhoto(cart, key);
}

export function ownsPhoto(cart: ActiveCart, key: string) {
  return (
    ownsUpload(cart, key) ||
    ((cart.source === "user" ||
      (typeof key === "string" && key.startsWith("gallery/"))) &&
      holdsPhoto(cart, key))
  );
}
