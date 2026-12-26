import { readCart } from "@/db/cart";
import { getPhotos, canViewPhoto } from "@/utils/s3";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> }
) {
  const key = (await params).key.join("/");
  const cart = await readCart();
  if (!cart || !canViewPhoto(cart, key))
    return new Response(null, { status: 404 });
  const thumbnail = await getPhotos().get("thumbnail/" + key);
  if (!thumbnail) return new Response(null, { status: 404 });
  return new Response(thumbnail.body, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(thumbnail.size),
      "Cache-Control": "private, no-store",
    },
  });
}
