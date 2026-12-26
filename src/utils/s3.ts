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

export function ownsPhoto(cart: ActiveCart, key: string) {
  return (
    ownsUpload(cart, key) ||
    ((cart.source === "user" ||
      (typeof key === "string" && key.startsWith("gallery/"))) &&
      cart.content.items?.some((item) =>
        item.files?.items.some((file) => file.s3Key === key),
      ) === true)
  );
}
