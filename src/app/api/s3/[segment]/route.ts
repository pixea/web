import { auth } from "@/auth";
import { readCart } from "@/db/cart";
import {
  MAX_FILE_SIZE,
  MAX_UNAUTHENTICATED_FILE_SIZE,
  MULTIPART_THRESHOLD,
  PART_SIZE,
} from "@/utils/file";
import { getPhotos, ownsPhoto, photoPrefix } from "@/utils/s3";
import { z } from "zod";

type Context = { params: Promise<{ segment: string }> };
const invalid = () => new Response("Invalid upload request", { status: 400 });
const denied = () => new Response("Not found", { status: 404 });
const maxParts = Math.ceil(MAX_FILE_SIZE / PART_SIZE);
const part = z.object({
  PartNumber: z.number().int().min(1).max(maxParts),
  ETag: z.string().min(1).max(512),
});
const completion = z.object({
  key: z.string(),
  uploadId: z.string().min(1),
  parts: z.array(part).min(1).max(maxParts),
});
const upload = z.object({
  fileSize: z.number().int().positive().max(MAX_FILE_SIZE),
  contentType: z
    .string()
    .max(128)
    .regex(/^[\w.+-]+\/[\w.+-]+$/),
});

export async function POST(request: Request, { params }: Context) {
  const { segment } = await params;
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return invalid();
  const cart = await readCart();
  if (!cart) return denied();
  const authenticated = !!(await auth())?.user?.id;
  const body = await request.json().catch(() => null);
  const photos = getPhotos();

  if (segment === "multipart-completion") {
    const data = completion.safeParse(body);
    if (!data.success) return invalid();
    const { key, uploadId, parts } = data.data;
    if (!authenticated || !ownsPhoto(cart, key)) return denied();
    parts.sort((a, b) => a.PartNumber - b.PartNumber);
    if (parts.some((part, i) => part.PartNumber !== i + 1)) return invalid();
    await photos
      .resumeMultipartUpload("original/" + key, uploadId)
      .complete(
        parts.map(({ PartNumber, ETag }) => ({
          partNumber: PartNumber,
          etag: ETag.replace(/^"|"$/g, ""),
        }))
      );
    return Response.json({
      key,
      location: "/api/s3/download?key=" + encodeURIComponent(key),
    });
  }

  const data = upload.safeParse(body);
  if (!data.success) return invalid();
  const { fileSize, contentType } = data.data;
  const key = photoPrefix(cart) + crypto.randomUUID();
  if (segment === "single-part") {
    if (
      fileSize >
      (authenticated ? MULTIPART_THRESHOLD : MAX_UNAUTHENTICATED_FILE_SIZE)
    )
      return invalid();
    return Response.json({
      url: "/api/s3/single-part?key=" + encodeURIComponent(key),
    });
  }
  if (segment !== "multipart") return denied();
  if (!authenticated) return new Response("Sign in required", { status: 401 });
  const result = await photos.createMultipartUpload("original/" + key, {
    httpMetadata: { contentType },
  });
  return Response.json({ key, uploadId: result.uploadId });
}

// OpenNext wraps the request body in a plain stream. R2 requires a
// known length, so stream through the Workers length check without buffering
// the whole photo. Only the local Node dev server lacks FixedLengthStream.
async function uploadBody(request: Request, size: number) {
  if (typeof FixedLengthStream === "undefined") {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== size) throw new Error("Incorrect upload size");
    return bytes;
  }
  const { readable, writable } = new FixedLengthStream(size);
  // A pipe error propagates to the readable side and rejects the R2 write.
  void request.body!.pipeTo(writable).catch(() => undefined);
  return readable;
}

export async function PUT(request: Request, { params }: Context) {
  const { segment } = await params;
  const query = new URL(request.url).searchParams;
  const key = query.get("key");
  const cart = await readCart();
  if (!key || !cart || !ownsPhoto(cart, key)) return denied();
  const size = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0 || !request.body)
    return invalid();
  const photos = getPhotos();
  const authenticated = !!(await auth())?.user?.id;
  if (segment === "multipart") {
    const id = query.get("uploadId");
    const number = Number(query.get("partNumber"));
    if (
      !authenticated ||
      !id ||
      size > PART_SIZE ||
      !Number.isInteger(number) ||
      number < 1 ||
      number > maxParts
    )
      return invalid();
    const part = await photos
      .resumeMultipartUpload("original/" + key, id)
      .uploadPart(number, await uploadBody(request, size));
    return new Response(null, { headers: { ETag: part.etag } });
  }
  if (segment !== "single-part") return denied();
  if (
    size > (authenticated ? MULTIPART_THRESHOLD : MAX_UNAUTHENTICATED_FILE_SIZE)
  )
    return invalid();
  const object = await photos.put(
    "original/" + key,
    await uploadBody(request, size),
    {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: {
        contentType:
          request.headers.get("content-type") || "application/octet-stream",
      },
    }
  );
  if (!object) return new Response("Already uploaded", { status: 409 });
  return new Response(null, {
    headers: {
      ETag: object.httpEtag,
      Location: "/api/s3/download?key=" + encodeURIComponent(key),
    },
  });
}

export async function GET(request: Request, { params }: Context) {
  if ((await params).segment !== "download") return denied();
  const key = new URL(request.url).searchParams.get("key");
  const cart = await readCart();
  if (!key || !cart || !ownsPhoto(cart, key)) return denied();
  const original = await getPhotos().get("original/" + key);
  if (!original) return denied();
  return new Response(original.body, {
    headers: {
      "Content-Type":
        original.httpMetadata?.contentType || "application/octet-stream",
      "Content-Disposition": "attachment",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Length": String(original.size),
      "Cache-Control": "private, no-store",
    },
  });
}

export async function DELETE(request: Request, { params }: Context) {
  if ((await params).segment !== "multipart") return denied();
  const query = new URL(request.url).searchParams;
  const key = query.get("key");
  const id = query.get("uploadId");
  const cart = await readCart();
  if (
    !key ||
    !id ||
    !cart ||
    !ownsPhoto(cart, key) ||
    !(await auth())?.user?.id
  )
    return denied();
  await getPhotos()
    .resumeMultipartUpload("original/" + key, id)
    .abort();
  return new Response(null, { status: 204 });
}
