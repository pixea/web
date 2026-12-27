import { eq } from "drizzle-orm";
import getDb from "@/db";
import { readCart } from "@/db/cart";
import { products } from "@/db/schema";
import { editorView, shareView } from "@/hooks/useCart/editor";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const active = await readCart();
  const headers = { "Cache-Control": "private, no-store" };
  if (!active) return new Response(null, { status: 410, headers });
  const cart = active.content;
  if (
    cart.saved === params.get("saved") &&
    String(shareView(cart)?.expires ?? "") === (params.get("expires") ?? "")
  )
    return new Response(null, { status: 204, headers });
  const item = cart.items?.find((line) => line.id === params.get("item"));
  if (!item?.productId) return new Response(null, { status: 409, headers });
  const product = await getDb().query.products.findFirst({
    where: eq(products.id, item.productId),
  });
  if (product?.status !== "active")
    return new Response(null, { status: 409, headers });
  return Response.json(await editorView(cart, product, item), { headers });
}
