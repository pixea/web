import { studioAccess } from "../db/permissions.ts";
import { createHash } from "node:crypto";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq, sql } from "drizzle-orm";
import getDb from "@/db";
import { galleryPhotos } from "@/db/schema";
import { managedGallery } from "./server";
import { formats, keyFor, maxBytes } from "./delivery";
import { getPhotos } from "@/utils/s3";
import { camera, headerBytes } from "@/utils/camera";

export async function storeGalleryPhoto(
  id: string,
  photoId: string,
  type: string,
  size: number,
  read: () => Promise<ArrayBuffer>,
) {
  const current = await managedGallery(id);
  if (!current) return 404;
  const db = getDb();
  const photo = await db.query.galleryPhotos.findFirst({
    where: and(
      eq(galleryPhotos.id, photoId),
      eq(galleryPhotos.galleryId, id),
      sql`(ready=1 or julianday(created)>julianday('now','-1 hour'))`,
    ),
  });
  if (!photo) return 404;
  if (photo.ready) return 204;

  if (
    (photo.sourceId
      ? !current.gallery.share ||
        current.gallery.delivery !== "selection" ||
        !current.gallery.selection?.includes(photo.sourceId)
      : current.gallery.share || current.gallery.selection) ||
    photo.size > maxBytes ||
    photo.size !== size ||
    !formats.includes(type)
  )
    return 400;

  const data = await read();
  if (data.byteLength !== photo.size) return 400;
  const images = getCloudflareContext().env.IMAGES;
  if (!images) return 503;
  const info = await images
    .info(new Response(data).body!)
    .catch(() => undefined);
  if (!info || !("width" in info)) return 422;
  const thumb = await images
    .input(new Response(data).body!)
    .transform({ width: 1200, height: 1200, fit: "scale-down" })
    .output({ format: "image/jpeg", anim: false })
    .catch(() => undefined);
  if (thumb?.contentType() !== "image/jpeg") return 422;
  const bytes = await thumb.response().arrayBuffer();
  const key = keyFor(id, photo.id);
  const bucket = getPhotos();
  const checksum = createHash("sha256")
    .update(new Uint8Array(data))
    .digest("hex");
  const settings =
    type === "image/jpeg" ? await camera(data.slice(0, headerBytes)) : {};
  const original = await bucket.put("original/" + key, data, {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: type },
    customMetadata: {
      checksum,
      ...(Object.keys(settings).length
        ? { camera: JSON.stringify(settings) }
        : {}),
      width: String(info.width),
      height: String(info.height),
    },
  });
  if (
    !original &&
    (await bucket.head("original/" + key))?.customMetadata?.checksum !==
      checksum
  )
    return 409;
  await bucket.put("thumbnail/" + key, bytes, {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: "image/jpeg" },
  });
  const d1 = db.$client;
  const [accepted] = await d1.batch([
    d1
      .prepare(
        `UPDATE galleryPhoto SET ready=1 WHERE id=? AND galleryId=? AND ready=0 AND julianday(created)>julianday('now','-1 hour')
      AND EXISTS(SELECT 1 FROM gallery JOIN photographer p ON p.userId=gallery.photographerId WHERE gallery.id=? AND ${studioAccess} AND
        ((galleryPhoto.sourceId IS NULL AND share IS NULL AND selection IS NULL) OR
         (galleryPhoto.sourceId IS NOT NULL AND delivery='selection' AND share=? AND galleryPhoto.sourceId IN (SELECT value FROM json_each(gallery.selection)))))`,
      )
      .bind(photo.id, id, id, current.gallery.share),
    d1
      .prepare(
        "UPDATE gallery SET revision=revision+1 WHERE id=? AND changes()=1",
      )
      .bind(id),
  ]);
  if (
    accepted.meta.changes ||
    (await d1
      .prepare(
        "SELECT id FROM galleryPhoto WHERE id=? AND galleryId=? AND ready=1",
      )
      .bind(photo.id, id)
      .first())
  )
    return 204;
  return 404;
}
