import { auth } from "@/auth";
import { can } from "@/lib/acl";
import { streamArchive } from "@/shop/archive";
import { download } from "@/shop/download";
import { printArchive } from "@/shop/print-archive";
import { staff } from "@/shop/staff-labels";
import { getPhotos } from "@/utils/s3";

/** Photos of chosen print jobs in one ZIP. */
export async function GET(request: Request) {
  if (!can((await auth())?.user, "backOffice"))
    return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  const locale = query.get("locale") === "sk" ? "sk" : "en";
  const keys = query.getAll("job").map((job) => {
    const at = job.indexOf(":");
    return { orderId: job.slice(0, at), itemId: job.slice(at + 1) };
  });
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
  const archive = await printArchive(
    keys,
    locale,
    query.get("photo") ?? undefined,
  );
  if ("error" in archive)
    return archive.error === "changed"
      ? new Response(null, { status: 404 })
      : new Response(
          staff[locale][archive.error === "large" ? "large" : "incomplete"],
          { status: archive.error === "large" ? 413 : 409, headers },
        );
  const photos = getPhotos();
  return download(
    streamArchive(
      archive.entries,
      async (key) => (await photos.get("original/" + key))?.body,
    ),
    {
      headers: {
        ...headers,
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${archive.name}.zip"`,
      },
    },
  );
}
