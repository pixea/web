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
      .update(owner + "/" + (cart.content.uploadId ?? cart.content.id))
      .digest("hex") + "/"
  );
}

export function ownsPhoto(cart: ActiveCart, key: string) {
  const prefix = photoPrefix(cart);
  return (
    typeof key === "string" &&
    key.startsWith(prefix) &&
    uuidV4.test(key.slice(prefix.length))
  );
}
