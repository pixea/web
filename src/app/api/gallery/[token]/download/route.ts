import { archiveLimit } from "@/studios/delivery";
import { sharedGallery } from "@/studios/server";
import { photoArchive } from "@/shop/archive";

// Use indices to keep even a 500-photo selection within URL limits.
// Pin indices to the current revision so a stale link cannot return other photos.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const entry = await sharedGallery((await params).token);
  if (!entry) return new Response(null, { status: 404 });
  const { gallery } = entry;
  const query = new URL(request.url).searchParams;
  if (query.get("v") !== String(gallery.revision))
    return new Response(null, { status: 409 });
  const ids = new Set(query.get("photos")?.split(","));
  const photos = gallery.photos.filter((_, index) => ids.has(String(index)));
  if (!photos.length || photos.length !== ids.size)
    return new Response(null, { status: 400 });
  if (photos.reduce((sum, photo) => sum + photo.size, 0) > archiveLimit)
    return new Response(null, { status: 413 });
  const part = query.get("part") ?? "";
  const suffix = /^[1-9][0-9]{0,2}$/.test(part) ? "-" + part : "";
  return photoArchive([photos], gallery.title + suffix, true);
}
