import { z } from "zod";
import { POST, PUT } from "@/app/api/s3/[segment]/route";
import { PUT as galleryPut } from "@/app/api/gallery/[id]/route";
import { PUT as correctionPut } from "@/app/api/corrections/[id]/route";
import { reservePhotos } from "@/app/[locale]/gallery/actions";
import {
  stageUploadsAction,
  removeFileFromCartItemAction,
} from "@/hooks/useCart/actions";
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
  z.object({ kind: z.literal("gallery"), galleryId: z.uuid() }),
  z.object({ kind: z.literal("cart"), productId: id, itemId: id.optional() }),
  z.object({ kind: z.literal("correction"), orderId: id, requestId: id }),
]);
type Destination = z.infer<typeof destination>;
export async function fetchPhoto(
  file: z.infer<typeof attachment>,
  limit = maxBytes,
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
    !formats.includes(type)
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
export async function putPhoto(c: Context, d: Destination, file: File) {
  if (!file.size || file.size > maxBytes || !formats.includes(file.type))
    throw new Problem(
      "Choose a supported original up to 20 MB or use the large-file web uploader.",
    );
  const origin = c.origin;
  const headers = {
    "content-length": String(file.size),
    "content-type": file.type,
    origin,
  };
  const opts = { method: "PUT", body: file, headers };
  if (d.kind === "gallery") {
    const ids = required(
      await reservePhotos(d.galleryId, [{ name: file.name, size: file.size }]),
    );
    const res = await galleryPut(
      new Request(
        origin + "/api/gallery/" + d.galleryId + "?photo=" + ids[0],
        opts,
      ),
      { params: Promise.resolve({ id: d.galleryId }) },
    );
    if (!res.ok)
      throw new Problem(
        "Gallery upload rejected. Check image format, capacity and sharing status.",
      );
    return { photoId: ids[0], size: file.size };
  }
  if (d.kind === "correction") {
    const res = await correctionPut(
      new Request(
        origin + "/api/corrections/" + encodeURIComponent(d.orderId),
        {
          ...opts,
          headers: {
            ...headers,
            "x-correction": d.requestId,
            "x-photo-name": encodeURIComponent(file.name),
            "x-upload-id": crypto.randomUUID(),
          },
        },
      ),
      { params: Promise.resolve({ id: d.orderId }) },
    );
    if (!res.ok) throw new Problem("Correction upload rejected");
    return { uploaded: true };
  }
  const cart = (await readCart()) ?? (await startCart());
  const itemId = d.itemId || crypto.randomUUID(),
    photoId = crypto.randomUUID();
  const endpoint = origin + "/api/s3/single-part",
    context = { params: Promise.resolve({ segment: "single-part" }) };
  const ticket = await POST(
    new Request(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fileSize: file.size,
        contentType: file.type,
        staged: photoId,
      }),
    }),
    context,
  );
  if (!ticket.ok) throw new Problem("Upload unavailable");
  const { url } = (await ticket.json()) as { url: string };
  await stageUploadsAction(
    itemId,
    d.productId,
    [{ name: file.name, id: photoId }],
    cart.content.id,
  );
  try {
    const sent = await PUT(new Request(origin + url, opts), context);
    if (!sent.ok) throw new Problem("Upload rejected");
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
  if (file) return putPhoto(c, d, await fetchPhoto(file));
  const params = new URLSearchParams({ upload: c.grant.id, ...d });
  return {
    picker: c.origin + "/api/connections?" + params.toString(),
    instruction:
      "Open the protected Pixea picker, upload original photos and refresh the cart or gallery.",
  };
}
