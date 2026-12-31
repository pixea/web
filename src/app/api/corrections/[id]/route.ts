import { correctionOrder, requests } from "@/shop/corrections/records";
import { raster, storeCorrectionPhoto } from "@/shop/corrections/upload";
import { getPhotos } from "@/utils/s3";
import { digest } from "@/shop/orders";

type Context = { params: Promise<{ id: string }> };
const deny = () => new Response(null, { status: 404 });
export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const key = query.get("key");
  const customer = await correctionOrder(id);
  const order = customer ?? (await correctionOrder(id, true));
  if (
    !order ||
    !key ||
    (!order.photoHold &&
      order.photoExpires !== null &&
      order.photoExpires <= Date.now())
  )
    return deny();
  const history = await requests(id);
  if (!history.length && customer) return deny();
  const sources = [
    ...order.snapshot.lines.flatMap((line) => line.item.files.items),
    ...history.flatMap((record) =>
      record.response
        ? record.response.snapshot.lines.flatMap(
            (line) => line.item.files.items,
          )
        : customer
          ? record.uploads
          : [],
    ),
  ];
  const file = sources.find((file) => digest(file.s3Key) === key);
  if (!file) return deny();
  const thumbnail = query.has("preview");
  const object = await getPhotos().get(
    (thumbnail ? "thumbnail/" : "original/") + file.s3Key,
  );
  const type = object?.httpMetadata?.contentType ?? "";
  if (!object) return deny();
  return new Response(object.body, {
    headers: {
      "Content-Type": raster.test(type) ? type : "application/octet-stream",
      "Content-Disposition": raster.test(type) ? "inline" : "attachment",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  let filename;
  try {
    filename = decodeURIComponent(request.headers.get("x-photo-name") ?? "");
  } catch {
    // Let the shared operation check access and the open correction first.
    // The filename schema rejects an empty name for authorized uploads.
    filename = "";
  }
  const result = await storeCorrectionPhoto(
    id,
    request.headers.get("x-correction"),
    {
      id: request.headers.get("x-upload-id"),
      name: filename,
      type: request.headers.get("content-type"),
      size: Number(request.headers.get("content-length")),
    },
    request,
  );
  return result.status === 200
    ? Response.json(result.file)
    : new Response(null, { status: result.status });
}
