import { readCart } from "@/db/cart";
import { photoSchema } from "@/db/validation";
import { getPhotos, ownsPhoto } from "@/utils/s3";
import { createThumbnail } from "@/utils/thumbnail";

export async function inspectUpload(input: unknown, gallery = false) {
  const file = photoSchema.parse(input);
  const cart = await readCart();
  if (!cart || !ownsPhoto(cart, file.s3Key)) throw new Error("Unknown photo");
  const object = await getPhotos().head("original/" + file.s3Key);
  if (!object || object.size !== file.size)
    throw new Error("Photo missing or incomplete");
  let metadata;
  try {
    metadata = await createThumbnail(file, cart.source === "user", gallery);
  } catch {
    console.warn("Thumbnail unavailable for uploaded photo");
  }
  return { file: { ...file, hasThumbnail: !!metadata }, metadata, cart };
}
