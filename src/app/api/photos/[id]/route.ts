import { ownedGallery, sharedGallery } from "@/studios/server";
import { getPhotos } from "@/utils/s3";
import { readCart } from "@/db/cart";
import { readOrder } from "@/shop/orders";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const search = new URL(request.url).searchParams;
  const gallery = search.get("gallery"),
    order = search.get("order"),
    line = search.get("line");
  let photos;
  const manage = search.get("manage");
  if (gallery) {
    photos = (await sharedGallery(gallery))?.gallery.photos;
  } else if (manage) {
    photos = (await ownedGallery(manage))?.photos;
  } else if (order) {
    photos = (
      await readOrder(order, search.has("staff"))
    )?.snapshot.lines?.flatMap((l) => l.item.files.items);
  } else if (line) {
    photos = (await readCart())?.content.items?.find((row) => row.id === line)
      ?.files?.items;
  }
  const photo = photos?.find((p) => p.id === id);
  if (!photo) return new Response(null, { status: 404 });
  const full = search.has("full") || !photo.hasThumbnail;
  const file = await getPhotos().get(
    (full ? "original/" : "thumbnail/") + photo.s3Key,
  );
  if (!file) return new Response(null, { status: 404 });
  const type = file.httpMetadata?.contentType ?? "application/octet-stream";
  const inline = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
  ].includes(type);
  return new Response(file.body as unknown as ReadableStream, {
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "Content-Type": inline ? type : "application/octet-stream",
      "Content-Disposition":
        search.has("download") || !inline
          ? "attachment; filename*=UTF-8''" + encodeURIComponent(photo.name)
          : "inline",
    },
  });
}
