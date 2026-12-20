import { photoArchive } from "@/shop/archive";
import { readOrder } from "@/shop/orders";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const order = await readOrder((await params).id, true);
  if (!order?.snapshot.lines) return new Response(null, { status: 404 });
  return photoArchive(
    order.snapshot.lines.map((line) => line.item.files.items),
    String(order.reference),
  );
}
