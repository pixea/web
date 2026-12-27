import { download } from "@/shop/download";
import { auth } from "@/auth";
import { createHash } from "node:crypto";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import getDb from "@/db";
import { galleryPhotos } from "@/db/schema";
import { fitsZip, photoFilename, streamArchive } from "@/shop/archive";
import { managedGallery, originals, sharedGallery } from "@/studios/server";
import {
  formats,
  keyFor,
  maxBytes,
  selectPhotos,
  splitDelivery,
} from "@/studios/delivery";
import { getPhotos } from "@/utils/s3";
import { camera, headerBytes } from "@/utils/camera";

type Context = { params: Promise<{ id: string }> };
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};
const denied = () =>
  new Response(null, { status: 404, headers: privateHeaders });
const success = () =>
  new Response(null, { status: 204, headers: privateHeaders });

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  if (
    request.headers.get("origin") !== new URL(request.url).origin ||
    request.headers.get("content-type") !== "application/json"
  )
    return denied();
  const key: unknown = await request.json().catch(() => null);
  if (typeof key !== "string" || !(await sharedGallery(id, key)))
    return denied();
  const response = new NextResponse(null, {
    status: 204,
    headers: privateHeaders,
  });
  response.cookies.set("gallery-" + id, key, {
    path: "/",
    httpOnly: true,
    secure: request.url.startsWith("https:"),
    sameSite: "lax",
  });
  return response;
}

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  const current = await managedGallery(id);
  const photoId = new URL(request.url).searchParams.get("photo");
  if (
    !current ||
    !photoId ||
    request.headers.get("origin") !== new URL(request.url).origin
  )
    return denied();
  const db = getDb();
  const photo = await db.query.galleryPhotos.findFirst({
    where: and(
      eq(galleryPhotos.id, photoId),
      eq(galleryPhotos.galleryId, id),
      sql`(ready=1 or julianday(created)>julianday('now','-1 hour'))`,
    ),
  });
  if (!photo) return denied();
  if (photo.ready) return success();
  const type = request.headers.get("content-type") ?? "";
  if (
    current.gallery.share ||
    photo.size > maxBytes ||
    photo.size !== Number(request.headers.get("content-length")) ||
    !formats.includes(type)
  )
    return new Response(null, { status: 400 });

  const data = await request.arrayBuffer();
  if (data.byteLength !== photo.size)
    return new Response(null, { status: 400 });
  const images = getCloudflareContext().env.IMAGES;
  if (!images) return new Response(null, { status: 503 });
  const info = await images
    .info(new Response(data).body!)
    .catch(() => undefined);
  if (!info || !("width" in info)) return new Response(null, { status: 422 });
  const thumb = await images
    .input(new Response(data).body!)
    .transform({ width: 1200, height: 1200, fit: "scale-down" })
    .output({ format: "image/jpeg", anim: false })
    .catch(() => undefined);
  if (thumb?.contentType() !== "image/jpeg")
    return new Response(null, { status: 422 });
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
    return new Response(null, { status: 409 });
  await bucket.put("thumbnail/" + key, bytes, {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: "image/jpeg" },
  });
  const d1 = db.$client;
  const [accepted] = await d1.batch([
    d1
      .prepare(
        `UPDATE galleryPhoto SET ready=1 WHERE id=? AND galleryId=? AND ready=0 AND julianday(created)>julianday('now','-1 hour')
      AND EXISTS(SELECT 1 FROM gallery JOIN photographer ON photographer.userId=gallery.photographerId WHERE gallery.id=? AND share IS NULL AND enabled=1)`,
      )
      .bind(photo.id, id, id),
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
    return success();
  return denied();
}

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const managing = query.get("owner") === "1";
  const current = managing ? await managedGallery(id) : await sharedGallery(id);
  if (!current || String(current.gallery.revision) !== query.get("v"))
    return denied();
  const sk = query.get("locale") === "sk";
  const missing = () =>
    new Response(
      sk
        ? "Fotografia chýba. Kontaktujte fotografa."
        : "An original is missing. Contact the photographer.",
      {
        status: 409,
        headers: {
          ...privateHeaders,
          "Content-Type": "text/plain; charset=utf-8",
        },
      },
    );
  const bucket = getPhotos();
  async function track(stream: ReadableStream<Uint8Array>) {
    if (managing || request.method !== "GET") return stream;
    const user = (await auth())?.user;
    if (!user?.verified || !user.id) return stream;
    const db = getDb().$client;
    const mark = db.prepare(
      "UPDATE galleryRecipient SET downloaded=? WHERE galleryId=? AND userId=? AND invitation=? AND downloaded IS NULL",
    );
    const invitation = current?.gallery.share;
    if (!invitation) return stream;
    return stream.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        async flush() {
          await mark
            .bind(Date.now(), id, user.id, invitation)
            .run()
            .catch(() => console.error("Download tracking failed"));
        },
      }),
    );
  }
  if (query.has("logo")) {
    const logo = current.owner.logo && (await bucket.get(current.owner.logo));
    if (!logo) return denied();
    return new Response(logo.body, {
      headers: { ...privateHeaders, "Content-Type": "image/png" },
    });
  }
  const photoId = query.get("photo");
  const preview = query.has("preview");
  if (photoId) {
    const photo = await getDb().query.galleryPhotos.findFirst({
      where: and(
        eq(galleryPhotos.id, photoId),
        eq(galleryPhotos.galleryId, id),
        eq(galleryPhotos.ready, true),
      ),
    });
    if (!photo) return denied();
    const object = await bucket.get(
      (preview ? "thumbnail/" : "original/") + keyFor(id, photo.id),
    );
    if (!object || (!preview && object.size !== photo.size))
      return preview ? denied() : missing();
    return download(preview ? object.body : await track(object.body), {
      headers: {
        ...privateHeaders,
        "Content-Type": preview ? "image/jpeg" : "application/octet-stream",
        "Content-Disposition": preview
          ? "inline"
          : "attachment; filename*=UTF-8''" +
            encodeURIComponent(photoFilename(photo.name)),
        "Content-Length": String(object.size),
      },
    });
  }
  if (managing || !/^[1-9]\d?$/.test(query.get("part") ?? "")) return denied();
  const photos = await originals(id);
  const selection = selectPhotos(photos, query.get("only"));
  if (!selection?.length) return denied();
  const parts = splitDelivery(selection);
  const number = Number(query.get("part"));
  const part = parts[number - 1];
  if (!part) return denied();
  const entries = part.photos.map((photo) => ({
    name:
      String(photos.indexOf(photo) + 1).padStart(3, "0") +
      "-" +
      photoFilename(photo.name),
    key: keyFor(id, photo.id),
    size: photo.size,
  }));
  if (!fitsZip(entries)) return denied();
  for (let i = 0; i < entries.length; i += 6) {
    const available = await Promise.all(
      entries
        .slice(i, i + 6)
        .map(
          async (entry) =>
            (await bucket.head("original/" + entry.key))?.size === entry.size,
        ),
    );
    if (available.includes(false)) return missing();
  }
  const body = streamArchive(
    entries,
    async (key) => (await bucket.get("original/" + key))?.body,
  );
  const filename =
    encodeURIComponent(
      current.gallery.title.replace(/[^\p{L}\p{N} _-]/gu, "_"),
    ) +
    (query.has("only") ? (sk ? "-vyber-" : "-favourites-") : "-") +
    number +
    "-" +
    parts.length +
    ".zip";
  return download(await track(body), {
    headers: {
      ...privateHeaders,
      "Content-Type": "application/zip",
      "Content-Disposition": "attachment; filename*=UTF-8''" + filename,
    },
  });
}
