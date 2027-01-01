import { proofImage } from "@/studios/proof";
import { storeGalleryPhoto } from "@/studios/upload";
import { download } from "@/shop/download";
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import getDb from "@/db";
import { galleryPhotos } from "@/db/schema";
import { archiveLength, photoFilename, streamArchive } from "@/shop/archive";
import { managedGallery, originals, sharedGallery } from "@/studios/server";
import { keyFor, selectPhotos, splitDelivery } from "@/studios/delivery";
import { getPhotos } from "@/utils/s3";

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
  const url = new URL(request.url);
  const photoId = url.searchParams.get("photo");
  if (!photoId || request.headers.get("origin") !== url.origin) return denied();
  const status = await storeGalleryPhoto(
    id,
    photoId,
    request.headers.get("content-type") ?? "",
    Number(request.headers.get("content-length")),
    () => request.arrayBuffer(),
  );
  return status === 204
    ? success()
    : status === 404
      ? denied()
      : new Response(null, { status });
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
        : "A photo is missing. Contact the photographer.",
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
  const proof = !managing && current.gallery.delivery === "selection";
  if (proof && (!photoId || !preview)) return denied();
  if (photoId) {
    const photo = await getDb().query.galleryPhotos.findFirst({
      where: and(
        eq(galleryPhotos.id, photoId),
        eq(galleryPhotos.galleryId, id),
        eq(galleryPhotos.ready, true),
      ),
    });
    if (
      !photo ||
      (!managing &&
        Boolean(photo.sourceId) !== (current.gallery.delivery === "delivered"))
    )
      return denied();
    const object = await bucket.get(
      (preview ? "thumbnail/" : "original/") + keyFor(id, photo.id),
    );
    if (!object || (!preview && object.size !== photo.size)) {
      await object?.body.cancel();
      return preview ? denied() : missing();
    }
    if (proof) {
      const body = proofImage(await object.arrayBuffer());
      return new Response(body, {
        headers: {
          ...privateHeaders,
          "Content-Type": "image/jpeg",
          "Content-Disposition": "inline",
        },
      });
    }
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
  const length = archiveLength(entries);
  if (length === undefined) return denied();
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
      "Content-Length": String(length),
      "Content-Disposition": "attachment; filename*=UTF-8''" + filename,
    },
  });
}
