import { z } from "zod";
import getDb from "@/db";
import {
  correctionOrder,
  requests,
  previewFile,
} from "@/shop/corrections/records";
import type { OrderItemFilePayload } from "@/db/validation";
import { MAX_UNAUTHENTICATED_FILE_SIZE } from "@/utils/file";
import { getPhotos } from "@/utils/s3";
import { uploadBody } from "@/utils/upload-body";
import { createThumbnail } from "@/utils/thumbnail";
import { digest } from "@/shop/orders";

type Context = { params: Promise<{ id: string }> };
const deny = () => new Response(null, { status: 404 });
const raster = /^image\/(?:jpeg|png|gif|webp|heic|heif|avif|tiff)$/;

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const key = query.get("key");
  const customer = await correctionOrder(id);
  const order = customer ?? (await correctionOrder(id, true));
  if (
    !order ||
    !key ||
    (!order.photoHold &&
      order.photoExpires !== null &&
      order.photoExpires <= Date.now())
  )
    return deny();
  const history = await requests(id);
  if (!history.length && customer) return deny();
  const sources = [
    ...order.snapshot.lines.flatMap((line) => line.item.files.items),
    ...history.flatMap((record) =>
      record.response
        ? record.response.snapshot.lines.flatMap(
            (line) => line.item.files.items,
          )
        : customer
          ? record.uploads
          : [],
    ),
  ];
  const file = sources.find((file) => digest(file.s3Key) === key);
  if (!file) return deny();
  const thumbnail = query.has("preview");
  const object = await getPhotos().get(
    (thumbnail ? "thumbnail/" : "original/") + file.s3Key,
  );
  const type = object?.httpMetadata?.contentType ?? "";
  if (!object) return deny();
  return new Response(object.body, {
    headers: {
      "Content-Type": raster.test(type) ? type : "application/octet-stream",
      "Content-Disposition": raster.test(type) ? "inline" : "attachment",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  const order = await correctionOrder(id);
  if (!order || order.status === "delivered") return deny();
  const [record] = await requests(id);
  if (
    !record ||
    record.response ||
    request.headers.get("x-correction") !== record.id
  )
    return deny();
  let filename;
  try {
    filename = decodeURIComponent(request.headers.get("x-photo-name") ?? "");
  } catch {
    return new Response(null, { status: 400 });
  }
  const input = z
    .object({
      id: z.uuid(),
      name: z.string().min(1).max(512),
      type: z.string().regex(raster),
      size: z.number().int().positive().max(MAX_UNAUTHENTICATED_FILE_SIZE),
    })
    .safeParse({
      id: request.headers.get("x-upload-id"),
      name: filename,
      type: request.headers.get("content-type"),
      size: Number(request.headers.get("content-length")),
    });
  if (!request.body || !input.success)
    return new Response(null, { status: 400 });
  const { id: upload, name, type, size } = input.data;
  const existing = record.uploads.find((file) => file.id === upload);
  if (existing) return Response.json(previewFile(existing));

  const s3Key = "corrections/" + record.id + "/" + upload;
  const photos = getPhotos();
  const path = "original/" + s3Key;
  const stored = await photos.put(path, await uploadBody(request, size), {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: type },
  });
  if (!stored && (await photos.head(path))?.size !== size) return deny();
  const file: OrderItemFilePayload = {
    id: upload,
    s3Key,
    name,
    size,
    pieces: 1,
    hasThumbnail: false,
  };
  file.metadata = await createThumbnail(file, true).catch(() => undefined);
  file.hasThumbnail = !!file.metadata;
  const result = await getDb()
    .$client.prepare(
      `UPDATE orderCorrection SET uploads=json_insert(uploads,'$[#]',json(?))
    WHERE id=? AND submittedAt IS NULL AND NOT EXISTS (SELECT 1 FROM json_each(uploads) WHERE json_extract(value,'$.id')=?)`,
    )
    .bind(JSON.stringify(file), record.id, upload)
    .run();
  if (!result.meta.changes) return deny();
  return Response.json(previewFile(file));
}
