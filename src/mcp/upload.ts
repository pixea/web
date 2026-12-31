import { getPathname } from "@/i18n/routing";
import { managedGallery, managedPhotos } from "@/studios/server";
import {
  MAX_UNAUTHENTICATED_FILE_SIZE,
  MAX_FILE_SIZE,
  MULTIPART_THRESHOLD,
} from "@/utils/file";
import { raster } from "@/shop/corrections/upload";
import { z } from "zod";
import { storeCartPhoto } from "@/shop/cart-upload";
import { photoPrefix } from "@/utils/s3";
import { storeGalleryPhoto } from "@/studios/upload";
import { storeCorrectionPhoto } from "@/shop/corrections/upload";
import { reservePhotos } from "@/studios/actions";
import {
  stageUploadsAction,
  removeFileFromCartItemAction,
} from "@/shop/cart/actions";
import { readCart, startCart } from "@/db/cart";
import { maxBytes, formats } from "@/studios/delivery";
import { id, Problem, required, type Context } from "./tools";

export const attachment = z.object({
  download_url: z.string().max(8000),
  file_id: id,
  mime_type: z.string().optional(),
  file_name: z.string().max(255).optional(),
});
export const destination = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("gallery"),
    galleryId: z.uuid(),
    pendingId: z.uuid().optional(),
  }),
  z.object({ kind: z.literal("cart"), productId: id, itemId: id.optional() }),
  z.object({ kind: z.literal("correction"), orderId: id, requestId: id }),
]);
type Destination = z.infer<typeof destination>;
export async function fetchPhoto(
  file: z.infer<typeof attachment>,
  limit = maxBytes,
  allowRaster = false,
) {
  const url = new URL(file.download_url);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !(
      /^(?:[\w-]+\.)*oaiusercontent\.com$/.test(url.hostname) ||
      url.hostname === "files.openai.com" ||
      url.hostname === "files.oaiusercontent.com"
    )
  )
    throw new Problem(
      "Use an original ChatGPT attachment or the private Pixea picker.",
    );
  // Keep the transfer on the validated host. Workers on our compatibility
  // date support manual redirects. Only accept a complete 200 response.
  const response = await fetch(url, {
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(45000),
  });
  const size = Number(response.headers.get("content-length"));
  const type = (
    file.mime_type ||
    response.headers.get("content-type") ||
    ""
  ).split(";")[0];
  if (
    response.status !== 200 ||
    !response.body ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > limit ||
    !(allowRaster ? raster.test(type) : formats.includes(type))
  ) {
    await response.body?.cancel();
    throw new Problem(
      "Unsupported format or length. Upload the original through Pixea.",
    );
  }
  const { readable, writable } = new FixedLengthStream(size);
  void response.body.pipeTo(writable).catch(() => undefined);
  return new File(
    [await new Response(readable).arrayBuffer()],
    file.file_name || "photo." + type.split("/")[1],
    { type },
  );
}
export async function putPhoto(d: Destination, file: File) {
  if (
    !file.size ||
    file.size >
      (d.kind === "gallery" ? maxBytes : MAX_UNAUTHENTICATED_FILE_SIZE) ||
    !(d.kind === "gallery"
      ? formats.includes(file.type)
      : raster.test(file.type))
  )
    throw new Problem(
      "Choose a supported original or use the full Pixea uploader.",
    );
  const read = () => file.arrayBuffer();
  const source = () => ({ body: file.stream(), arrayBuffer: read });
  if (d.kind === "gallery") {
    if (d.pendingId) {
      const { gallery } = required(await managedGallery(d.galleryId));
      const row = (await managedPhotos(d.galleryId)).pending.find(
        (p) => p.id === d.pendingId,
      );
      if (
        gallery.share ||
        !row ||
        row.name !== file.name ||
        row.size !== file.size
      )
        throw new Problem(
          "Select the same unfinished file or refresh the gallery.",
        );
    }
    const ids = d.pendingId
      ? [d.pendingId]
      : required(
          await reservePhotos(d.galleryId, [
            { name: file.name, size: file.size },
          ]),
        );
    const status = await storeGalleryPhoto(
      d.galleryId,
      ids[0],
      file.type,
      file.size,
      read,
    );
    if (status !== 204)
      throw new Problem(
        "Gallery upload rejected. Check image format, capacity and sharing status.",
      );
    return { photoId: ids[0], size: file.size };
  }
  if (d.kind === "correction") {
    const result = await storeCorrectionPhoto(
      d.orderId,
      d.requestId,
      {
        id: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        type: file.type,
      },
      source(),
    );
    if (result.status !== 200) throw new Problem("Correction upload rejected");
    return { uploaded: true };
  }
  const cart = (await readCart()) ?? (await startCart());
  const itemId = d.itemId || crypto.randomUUID(),
    photoId = crypto.randomUUID();
  const key = photoPrefix(cart) + crypto.randomUUID();
  await stageUploadsAction(
    itemId,
    d.productId,
    [{ name: file.name, id: photoId }],
    cart.content.id,
  );
  try {
    const active = required(await readCart());
    if (active.content.id !== cart.content.id)
      throw new Problem("Cart changed");
    const sent = await storeCartPhoto(
      active,
      key,
      photoId,
      file.size,
      file.type,
      source(),
    );
    if (sent.status !== 200) throw new Problem("Upload rejected");
    const photo = (await readCart())?.content.items
      ?.find((i) => i.id === itemId)
      ?.files?.items.find((i) => i.id === photoId);
    if (!photo)
      throw new Problem("Cart changed. Check the cart before retrying.");
    return {
      itemId,
      photoId,
      size: photo.size,
      width: photo.metadata?.width,
      height: photo.metadata?.height,
    };
  } catch (e) {
    await removeFileFromCartItemAction(
      itemId,
      d.productId,
      photoId,
      cart.content.id,
    ).catch(() => {});
    throw e;
  }
}
export async function upload(
  c: Context,
  d: Destination,
  file?: z.infer<typeof attachment>,
) {
  if (file)
    return putPhoto(
      d,
      await fetchPhoto(
        file,
        d.kind === "gallery" ? maxBytes : MAX_UNAUTHENTICATED_FILE_SIZE,
        d.kind !== "gallery",
      ),
    );
  const params = new URLSearchParams({ upload: c.grant.id, ...d });
  return {
    ...(d.kind === "cart" &&
      d.itemId && {
        itemId: d.itemId,
        fullUploader:
          c.origin +
          getPathname({
            locale: c.locale,
            href: {
              pathname: "/order/item/[id]",
              params: { id: d.itemId },
              query: { productId: d.productId },
            },
          }),
        maxFileBytes: c.grant.principal.startsWith("u:")
          ? MAX_FILE_SIZE
          : MAX_UNAUTHENTICATED_FILE_SIZE,
        multipartThreshold: MULTIPART_THRESHOLD,
      }),
    picker: c.origin + "/api/connections?" + params.toString(),
    instruction:
      "Open the protected Pixea picker and refresh after uploading. For larger orders or other print file types use fullUploader for the same item.",
  };
}
