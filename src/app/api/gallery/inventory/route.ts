import { auth } from "@/auth";
import getDb from "@/db";
import { getPhotos } from "@/utils/s3";

export async function GET(request: Request) {
  if ((await auth())?.user.role !== "admin")
    return new Response(null, { status: 404 });
  const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;
  const page = await getPhotos().list({ limit: 100, cursor });
  const keys = page.objects.map((file) =>
    file.key.replace(/^(original|thumbnail)\//, ""),
  );
  const references = await getDb()
    .$client.prepare(
      `
    SELECT value AS key,
      CASE
        WHEN EXISTS (SELECT 1 FROM orderCorrection WHERE instr(uploads,value) OR instr(response,value)) THEN 'order'
        WHEN EXISTS (SELECT 1 FROM galleryPhoto WHERE value='gallery/'||galleryId||'/'||id AND ready) THEN 'gallery'
        WHEN EXISTS (SELECT 1 FROM "guest-cart" WHERE instr(content,value))
          OR EXISTS (SELECT 1 FROM "user" WHERE instr(cart,value)) THEN 'cart'
        WHEN EXISTS (SELECT 1 FROM "order" WHERE instr(snapshot,value) OR instr(items,value)) THEN 'order'
        WHEN EXISTS (SELECT 1 FROM galleryPhoto WHERE value='gallery/'||galleryId||'/'||id AND NOT ready) THEN 'pending'
      END AS reason FROM json_each(?)
  `,
    )
    .bind(JSON.stringify(keys))
    .all<{ key: string; reason: string | null }>();
  const reasons = new Map(
    references.results.map((row) => [row.key, row.reason]),
  );
  const objects = page.objects.map((object, index) => {
    const ageDays = Math.max(
      0,
      Math.floor((Date.now() - object.uploaded.getTime()) / 86400000),
    );
    const key = keys[index];
    const reason = reasons.get(key);
    const known =
      /^(?:gallery\/[0-9a-f-]{36}|[0-9a-f]{64})\/[0-9a-f-]{36}$/.test(key);
    const state =
      reason ||
      (reason !== null || !known
        ? "uncertain"
        : ageDays < 1
          ? "recent"
          : "unreferenced");
    return {
      type: object.key.split("/")[0],
      bytes: object.size,
      ageDays,
      state,
    };
  });
  return Response.json(
    { objects, next: page.truncated ? page.cursor : null },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
