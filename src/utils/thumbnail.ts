import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getPhotos } from "@/utils/s3";
import { camera, headerBytes, photoIdentity } from "./camera";
import {
  MAX_THUMBNAIL_SIZE,
  MAX_UNAUTHENTICATED_THUMBNAIL_SIZE,
  SUPPORTED_THUMBNAIL_TYPES,
} from "./file";

export async function uploadDetails(photo: R2Object, isAuthenticated: boolean) {
  const metadata = photoIdentity(photo);
  const original = { metadata, hasThumbnail: false };
  const photos = getPhotos();
  const images = getCloudflareContext().env.IMAGES;
  const type = metadata.format ?? "";
  const limit = isAuthenticated
    ? MAX_THUMBNAIL_SIZE
    : MAX_UNAUTHENTICATED_THUMBNAIL_SIZE;
  const preview = photo.size <= limit;
  const jpeg = type === "image/jpeg" || type === "image/jpg";
  if (
    !photo.key.startsWith("original/") ||
    !SUPPORTED_THUMBNAIL_TYPES.includes(type)
  )
    return original;

  const header =
    jpeg || (!preview && images)
      ? await photos
          .get(photo.key, {
            range: { offset: 0, length: Math.min(photo.size, headerBytes) },
          })
          .then((source) => source?.arrayBuffer())
          .catch(() => undefined)
      : undefined;
  if (header && jpeg) Object.assign(metadata, await camera(header));
  if (!images) return original;

  try {
    const source = preview
      ? (await photos.get(photo.key))?.body
      : header && new Response(header).body;
    if (!source) return original;
    const [infoStream, imageStream] = preview ? source.tee() : [source];
    const [info, thumbnail] = await Promise.all([
      images.info(infoStream),
      imageStream &&
        images
          .input(imageStream)
          .transform({ width: 256, height: 256, fit: "cover", gravity: "auto" })
          .output({ format: "image/jpeg", anim: false })
          .catch(() => undefined),
    ]);
    if (!("width" in info)) return original;
    Object.assign(metadata, {
      type: info.format.replace(/^image\//, ""),
      width: info.width,
      height: info.height,
    });
    if (thumbnail?.contentType() !== "image/jpeg") return original;
    await photos.put(
      photo.key.replace(/^original\//, "thumbnail/"),
      await thumbnail.response().arrayBuffer(),
      { httpMetadata: { contentType: "image/jpeg" } },
    );
    return { metadata, hasThumbnail: true };
  } catch {
    return original;
  }
}
