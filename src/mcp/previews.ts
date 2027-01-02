import { z } from "zod";
import { getPhotos } from "@/utils/s3";
import { readCart } from "@/db/cart";
import { findOrder } from "@/shop/orders";
import { managedGallery, sharedGallery, originals } from "@/studios/server";
import { keyFor, markedKey } from "@/studios/delivery";
import { cropArea, photoFit, type Crop } from "@/utils/photo-fit";
import { id, tool, card, required, revision, Problem } from "./tools";

// Return only a bounded thumbnail in widget metadata, never a storage key,
// durable file capability or original in the model's conversation.
export class Preview {
  constructor(
    readonly summary: Record<string, unknown>,
    readonly thumbnail?: string,
  ) {}
}
async function preview(
  key: string,
  summary: Record<string, unknown>,
  path = "thumbnail/" + key,
) {
  const o = await getPhotos().get(path);
  if (!o || o.size > 600000) {
    await o?.body.cancel();
    return new Preview({ ...summary, available: false });
  }
  return new Preview(
    { ...summary, available: true },
    "data:image/jpeg;base64," +
      Buffer.from(await o.arrayBuffer()).toString("base64"),
  );
}
function printLayout(
  file: { metadata?: Record<string, unknown>; crop?: Crop },
  dimensions?: number[],
) {
  const fit = dimensions && photoFit(file.metadata, dimensions);
  if (!fit) return { dimensions, quality: "unknown" };
  const area = cropArea(fit, file.crop);
  return {
    dimensions,
    aspect: area.width / area.height,
    crop: file.crop,
    area,
    ppi: fit.ppi,
    quality: fit.soft ? "soft" : "ok",
  };
}
export const adminPreview = tool(
  "print_preview",
  "Show a cropped thumbnail to the operator. Line and photo indexes start at zero.",
  { orderId: id, line: revision, photo: revision },
  "read",
  async (a) => {
    const o = required(await findOrder(a.orderId));
    if (!o.photoHold && o.photoExpires !== null && o.photoExpires <= Date.now())
      throw new Problem("Photos expired");
    const line = required(o.snapshot.lines[a.line]),
      file = required(line.item.files.items[a.photo]);
    return preview(file.s3Key, {
      label: file.name,
      ...printLayout(file, line.item.size.dimensions),
      quantity: file.pieces ?? line.item.files.pieces,
    });
  },
  card,
);
export const cartPreview = tool(
  "crop_preview",
  "Show a customer how one photo fits the current print format.",
  { itemId: id, photoId: id },
  "read",
  async (a) => {
    const cart = required(await readCart());
    const item = required(cart.content.items?.find((i) => i.id === a.itemId));
    const file = required(item.files?.items.find((i) => i.id === a.photoId));
    return preview(file.s3Key, {
      label: file.name,
      ...printLayout(file, item.size?.dimensions),
      quantity: file.pieces ?? item.files?.pieces,
    });
  },
  card,
);
export function galleryPreview(studio: boolean) {
  return tool(
    "gallery_preview",
    "Display a private gallery thumbnail.",
    { galleryId: z.uuid(), photoId: z.uuid() },
    "read",
    async (a) => {
      const { gallery } = required(
        await (studio
          ? managedGallery(a.galleryId)
          : sharedGallery(a.galleryId)),
      );
      const photo = required(
        (await originals(a.galleryId)).find((f) => f.id === a.photoId),
      );
      const key = keyFor(a.galleryId, photo.id);
      return preview(
        key,
        { label: photo.name },
        !studio && gallery.watermark
          ? markedKey(a.galleryId, photo.id)
          : undefined,
      );
    },
    card,
  );
}
