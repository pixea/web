import { getCloudflareContext } from "@opennextjs/cloudflare";

import type { OrderItemFilePayload } from "@/db/validation";
import { getPhotos } from "@/utils/s3";
import {
  MAX_THUMBNAIL_SIZE,
  MAX_UNAUTHENTICATED_THUMBNAIL_SIZE,
  SUPPORTED_THUMBNAIL_TYPES,
} from "./file";

export async function createThumbnail(
  file: OrderItemFilePayload,
  isAuthenticated: boolean,
  gallery = false,
) {
  const images = getCloudflareContext().env.IMAGES;
  if (!images) throw new Error("Missing IMAGES binding");

  const photos = getPhotos();
  const original = await photos.get(`original/${file.s3Key}`);
  if (!original) throw new Error("Original photo not found");

  const limit = isAuthenticated
    ? MAX_THUMBNAIL_SIZE
    : MAX_UNAUTHENTICATED_THUMBNAIL_SIZE;
  const contentType = original.httpMetadata?.contentType ?? "";
  if (
    !original.size ||
    original.size > limit ||
    !SUPPORTED_THUMBNAIL_TYPES.includes(contentType)
  ) {
    await original.body.cancel();
    throw new Error("Unsupported thumbnail size or format");
  }

  // Read the original once. The Images service decodes HEIC and handles EXIF orientation.
  const [metadataStream, imageStream] = original.body.tee();
  const [metadata, thumbnail] = await Promise.all([
    images.info(metadataStream),
    images
      .input(imageStream)
      // One reusable, uncropped preview per gallery photo, including the cover and lightbox.
      .transform(
        gallery
          ? { width: 1440, height: 1440, fit: "scale-down" }
          : { width: 256, height: 256, fit: "cover", gravity: "auto" },
      )
      .output({ format: "image/jpeg", anim: false }),
  ]);

  // SVG may be returned unchanged. Only persist a raster preview.
  if (!("width" in metadata) || thumbnail.contentType() !== "image/jpeg") {
    throw new Error("Could not create a JPEG thumbnail");
  }

  await photos.put(
    `thumbnail/${file.s3Key}`,
    await thumbnail.response().arrayBuffer(),
    { httpMetadata: { contentType: "image/jpeg" } },
  );

  return {
    type: metadata.format.replace(/^image\//, ""),
    width: metadata.width,
    height: metadata.height,
  };
}
