import { addFileToCartItemAction } from "@/hooks/useCart/actions";
import type { ActiveCart } from "@/db/cart";

import { uploadBody } from "@/utils/upload-body";
import { readCart } from "@/db/cart";
import {
  MAX_FILE_SIZE,
  MAX_UNAUTHENTICATED_FILE_SIZE,
  MULTIPART_THRESHOLD,
  PART_SIZE,
} from "@/utils/file";
import { getPhotos, canViewPhoto, ownsUpload, photoPrefix } from "@/utils/s3";
import { z } from "zod";

async function attach(
  cart: ActiveCart,
  key: string,
  id: string | null | undefined,
  size: number,
) {
  if (!id) return;
  const item = cart.content.items?.find((i) =>
    i.pendingUploads?.some((f) => f.id === id),
  );
  const pending = item?.pendingUploads?.find((f) => f.id === id);
  if (
    !pending ||
    !item?.id ||
    !item.productId ||
    (cart.access && !cart.access.resume && cart.content.share?.item !== item.id)
  )
    return;
  await addFileToCartItemAction(item.id, item.productId, {
    id,
    name: pending.name,
    s3Key: key,
    size,
    hasThumbnail: false,
  });
}

type Context = { params: Promise<{ segment: string }> };
const invalid = () => new Response("Invalid upload request", { status: 400 });
const denied = () => new Response("Not found", { status: 404 });
const maxParts = Math.ceil(MAX_FILE_SIZE / PART_SIZE);
const part = z.object({
  PartNumber: z.number().int().min(1).max(maxParts),
  ETag: z.string().min(1).max(512),
});
const completion = z.object({
  staged: z.string().uuid().optional(),
  key: z.string(),
  uploadId: z.string().min(1),
  parts: z.array(part).min(1).max(maxParts),
});
const upload = z.object({
  staged: z.string().uuid().optional(),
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
  const authenticated = cart.source === "user" && !cart.access;
  const body = await request.json().catch(() => null);
  const photos = getPhotos();

  if (segment === "multipart-completion") {
    const data = completion.safeParse(body);
    if (!data.success) return invalid();
    const { key, uploadId, parts } = data.data;
    if (!authenticated || !ownsUpload(cart, key)) return denied();
    parts.sort((a, b) => a.PartNumber - b.PartNumber);
    if (parts.some((part, i) => part.PartNumber !== i + 1)) return invalid();
    const result = await photos
      .resumeMultipartUpload("original/" + key, uploadId)
      .complete(
        parts.map(({ PartNumber, ETag }) => ({
          partNumber: PartNumber,
          etag: ETag.replace(/^"|"$/g, ""),
        })),
      );
    await attach(cart, key, data.data.staged, result.size);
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
      url:
        "/api/s3/single-part?key=" +
        encodeURIComponent(key) +
        (data.data.staged ? "&staged=" + data.data.staged : ""),
    });
  }
  if (segment !== "multipart") return denied();
  if (!authenticated) return new Response("Sign in required", { status: 401 });
  const result = await photos.createMultipartUpload("original/" + key, {
    httpMetadata: { contentType },
  });
  return Response.json({ key, uploadId: result.uploadId });
}

export async function PUT(request: Request, { params }: Context) {
  const { segment } = await params;
  const query = new URL(request.url).searchParams;
  const key = query.get("key");
  const cart = await readCart();
  if (!key || !cart || !ownsUpload(cart, key)) return denied();
  const size = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0 || !request.body)
    return invalid();
  const photos = getPhotos();
  const authenticated = cart.source === "user" && !cart.access;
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
    },
  );
  if (!object) return new Response("Already uploaded", { status: 409 });
  await attach(cart, key, query.get("staged"), size);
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
  if (!key || !cart || !canViewPhoto(cart, key)) return denied();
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
    !ownsUpload(cart, key) ||
    cart.source !== "user" ||
    cart.access
  )
    return denied();
  await getPhotos()
    .resumeMultipartUpload("original/" + key, id)
    .abort();
  return new Response(null, { status: 204 });
}
