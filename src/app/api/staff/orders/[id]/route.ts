import { can } from "@/lib/acl";
import { download } from "@/shop/download";
import { auth } from "@/auth";
import { getPhotos } from "@/utils/s3";
import { findOrder } from "@/shop/orders";
import { archiveLength, printFile, streamArchive } from "@/shop/archive";
import { staff } from "@/shop/staff-labels";
import { missingPhotos, printJob } from "@/shop/print-job";

function index(value: string | null) {
  return value && /^(0|[1-9]\d*)$/.test(value) ? Number(value) : -1;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const deny = () => new Response(null, { status: 404 });
  if (!can((await auth())?.user, "backOffice")) return deny();
  const order = await findOrder((await params).id);
  if (
    !order ||
    (!order.photoHold &&
      order.photoExpires !== null &&
      order.photoExpires <= Date.now())
  )
    return deny();

  const query = new URL(request.url).searchParams;
  const locale = query.get("locale") === "sk" ? "sk" : "en";
  const photos = getPhotos();
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };

  if (query.get("archive") === "1") {
    const { entries, originals } = printJob(order, locale);
    const length = archiveLength(entries);
    if (length === undefined)
      return new Response(staff[locale].large, { status: 413, headers });
    if (!originals.length || (await missingPhotos(originals)).size) {
      return new Response(staff[locale].incomplete, { status: 409, headers });
    }
    const body = streamArchive(
      entries,
      async (key) => (await photos.get("original/" + key))?.body,
    );
    return download(body, {
      headers: {
        ...headers,
        "Content-Type": "application/zip",
        "Content-Length": String(length),
        "Content-Disposition": `attachment; filename="Pixea-${order.reference}.zip"`,
      },
    });
  }
  const line = index(query.get("line"));
  const photo = index(query.get("photo"));
  const product = order.snapshot.lines[line];
  const file = product?.item.files.items[photo];
  if (!file) return deny();
  const preview = query.get("preview") === "1";
  const object = await photos.get(
    (preview ? "thumbnail/" : "original/") + file.s3Key,
  );
  if (!object || (!preview && object.size !== file.size)) return deny();
  return download(object.body, {
    headers: {
      ...headers,
      "Content-Type": preview ? "image/jpeg" : "application/octet-stream",
      "Content-Length": String(object.size),
      "Content-Disposition": preview
        ? "inline"
        : "attachment; filename*=UTF-8''" +
          encodeURIComponent(
            printFile(product, line, photo).name.replace("/", "-"),
          ),
    },
  });
}
