import { studioAccess } from "../db/permissions.ts";
import { createHash } from "node:crypto";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq, sql } from "drizzle-orm";
import getDb from "@/db";
import { galleryPhotos } from "@/db/schema";
import { managedGallery } from "./server";
import { formats, keyFor, markedKey, maxBytes } from "./delivery";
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

  if (photo.size > maxBytes || photo.size !== size || !formats.includes(type))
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
        // Clients point at photos by their place. In a shared gallery a new
        // one therefore always goes last, in the order uploads finish.
        `UPDATE galleryPhoto SET ready=1,created=iif((SELECT share FROM gallery WHERE id=galleryPhoto.galleryId) IS NULL,created,
          strftime('%Y-%m-%dT%H:%M:%fZ',max(julianday('now'),coalesce((SELECT max(julianday(o.created)) FROM galleryPhoto o WHERE o.galleryId=galleryPhoto.galleryId AND o.ready=1),0)+0.002/86400)))
        WHERE id=? AND galleryId=? AND ready=0 AND julianday(created)>julianday('now','-1 hour')
      AND EXISTS(SELECT 1 FROM gallery JOIN photographer p ON p.userId=gallery.photographerId WHERE gallery.id=? AND ${studioAccess})`,
      )
      .bind(photo.id, id, id),
    d1
      .prepare(
        "UPDATE gallery SET revision=revision+1 WHERE id=? AND share IS NULL AND changes()=1",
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

/** Keeps a preview with the studio's name across it, drawn in the
 *  photographer's browser. Clients of a marked gallery see only these. */
export async function storeMarked(
  id: string,
  photoId: string,
  type: string,
  size: number,
  read: () => Promise<ArrayBuffer>,
) {
  const current = await managedGallery(id);
  if (!current) return 404;
  if (type !== "image/jpeg" || !(size > 0 && size <= 3_000_000)) return 400;
  const photo = await getDb().query.galleryPhotos.findFirst({
    where: and(
      eq(galleryPhotos.id, photoId),
      eq(galleryPhotos.galleryId, id),
      eq(galleryPhotos.ready, true),
    ),
  });
  if (!photo) return 404;
  const data = await read();
  const images = getCloudflareContext().env.IMAGES;
  if (!images) return 503;
  const info = await images
    .info(new Response(data).body!)
    .catch(() => undefined);
  if (info?.format !== "image/jpeg") return 422;
  await getPhotos().put(markedKey(id, photo.id), data, {
    httpMetadata: { contentType: "image/jpeg" },
  });
  return 204;
}
