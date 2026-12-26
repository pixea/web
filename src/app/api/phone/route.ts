import { eq } from "drizzle-orm";
import { z } from "zod";
import getDb from "@/db";
import { CartExpired } from "@/db/cart";
import { authorizePhone, PairingEnded } from "@/db/phone";
import { products } from "@/db/schema";
import type { OrderItemFilePayload, ShoppingCartItem } from "@/db/validation";
import { MAX_UNAUTHENTICATED_FILE_SIZE } from "@/utils/file";
import { getPhotos, photoPrefix } from "@/utils/s3";
import { uploadBody } from "@/utils/upload-body";
import { createThumbnail } from "@/utils/thumbnail";
import { quoteItem } from "@/utils/pricing";

class PhotoLimit extends Error {}

async function checkProduct(item: ShoppingCartItem) {
  if (!item.productId) throw new PairingEnded();
  const product = await getDb().query.products.findFirst({
    where: eq(products.id, item.productId),
  });
  if (!product || product.status !== "active") throw new PairingEnded();
  if ((item.files?.items.length ?? 0) >= (product.files.max ?? Infinity))
    throw new PhotoLimit();
  return product;
}

function failure(error: unknown) {
  if (error instanceof PairingEnded || error instanceof CartExpired)
    return new Response(null, { status: 410 });
  if (error instanceof URIError) return new Response(null, { status: 400 });
  if (error instanceof PhotoLimit) return new Response(null, { status: 409 });
  return new Response(null, { status: 503 });
}

export async function POST(request: Request) {
  try {
    const change = await authorizePhone(request);
    let expires = 0;
    await change((session) => {
      expires = session.expires;
    });
    return Response.json(
      { expires },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failure(error);
  }
}

const photo = z.object({
  id: z.uuid(),
  type: z.string().regex(/^image\/[a-zA-Z0-9.+-]{1,60}$/),
  name: z.string().min(1).max(512),
  size: z.number().int().positive().max(MAX_UNAUTHENTICATED_FILE_SIZE),
});

export async function PUT(request: Request) {
  try {
    const change = await authorizePhone(request);
    const parsed = photo.safeParse({
      id: request.headers.get("x-upload-id"),
      type: request.headers.get("content-type"),
      name: decodeURIComponent(request.headers.get("x-photo-name") ?? ""),
      size: Number(request.headers.get("content-length")),
    });
    if (!request.body || !parsed.success)
      return new Response(null, { status: 400 });
    const { id, type, name, size } = parsed.data;
    let s3Key = "";
    await change(async (session, item, cart) => {
      if (session.files[id]?.done) {
        s3Key = "";
        return;
      }
      await checkProduct(item);
      const entry = (session.files[id] ??= {
        key: photoPrefix(cart) + crypto.randomUUID(),
      });
      s3Key = entry.key;
    });
    if (!s3Key) return new Response(null, { status: 204 });

    const photos = getPhotos();
    const path = "original/" + s3Key;
    const stored = await photos.put(path, await uploadBody(request, size), {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: type },
    });
    if (!stored && (await photos.head(path))?.size !== size)
      return new Response(null, { status: 400 });

    const file: OrderItemFilePayload = {
      id: s3Key.split("/")[1],
      name,
      size,
      s3Key,
      pieces: 1,
      hasThumbnail: false,
    };
    file.metadata = await createThumbnail(file, false).catch(() => undefined);
    file.hasThumbnail = !!file.metadata;
    await change(async (session, item) => {
      const entry = session.files[id];
      if (!entry || entry.key !== s3Key || !item.productId)
        throw new PairingEnded();
      if (entry.done) return;
      const product = await checkProduct(item);
      const files = (item.files ??= { pieces: 1, items: [] });
      files.items.push(file);
      item.uploadOrder?.push(file.id);
      entry.done = true;
      const quote = quoteItem(product, item);
      item.price = quote.ok ? quote.item.price : undefined;
    });
    return new Response(null, { status: 204 });
  } catch (error) {
    return failure(error);
  }
}
