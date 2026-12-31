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
import { uploadBody, type UploadSource } from "@/utils/upload-body";
import { uploadDetails } from "@/utils/thumbnail";

export const raster = /^image\/(?:jpeg|png|gif|webp|heic|heif|avif|tiff)$/;

export async function storeCorrectionPhoto(
  id: string,
  requestId: string | null,
  inputFile: {
    id: string | null;
    name: string;
    type: string | null;
    size: number;
  },
  source: UploadSource,
) {
  const order = await correctionOrder(id);
  if (!order || order.status === "delivered") return { status: 404 } as const;
  const [record] = await requests(id);
  if (!record || record.response || requestId !== record.id)
    return { status: 404 } as const;
  const input = z
    .object({
      id: z.uuid(),
      name: z.string().min(1).max(512),
      type: z.string().regex(raster),
      size: z.number().int().positive().max(MAX_UNAUTHENTICATED_FILE_SIZE),
    })
    .safeParse(inputFile);
  if (!source.body || !input.success) return { status: 400 } as const;
  const { id: upload, name, type, size } = input.data;
  const existing = record.uploads.find((file) => file.id === upload);
  if (existing) return { status: 200, file: previewFile(existing) } as const;

  const s3Key = "corrections/" + record.id + "/" + upload;
  const photos = getPhotos();
  const path = "original/" + s3Key;
  const stored = await photos.put(path, await uploadBody(source, size), {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: type },
  });
  const photo = stored ?? (await photos.head(path));
  if (photo?.size !== size || photo.httpMetadata?.contentType !== type)
    return { status: 404 } as const;
  const file: OrderItemFilePayload = {
    id: upload,
    s3Key,
    name,
    size,
    pieces: 1,
    ...(await uploadDetails(photo, true)),
  };
  const result = await getDb()
    .$client.prepare(
      `UPDATE orderCorrection SET uploads=json_insert(uploads,'$[#]',json(?))
    WHERE id=? AND submittedAt IS NULL AND NOT EXISTS (SELECT 1 FROM json_each(uploads) WHERE json_extract(value,'$.id')=?)`,
    )
    .bind(JSON.stringify(file), record.id, upload)
    .run();
  if (!result.meta.changes) return { status: 404 } as const;
  return { status: 200, file: previewFile(file) } as const;
}
