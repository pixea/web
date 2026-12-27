import { auth } from "@/auth";
import getDb from "@/db";
import { inventoryState } from "@/studios/inventory";
import { getPhotos } from "@/utils/s3";

export async function GET(request: Request) {
  if ((await auth())?.user.role !== "admin")
    return new Response(null, { status: 404 });
  const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;
  const page = await getPhotos().list({ limit: 100, cursor });
  const now = Date.now();
  const keys = page.objects.map((file) => ({
    path: file.key,
    key: file.key.replace(/^(original|thumbnail)\//, ""),
  }));
  const references = await getDb()
    .$client.prepare(
      `
    WITH files AS (SELECT value->>'path' AS path, value->>'key' AS value FROM json_each(?))
    SELECT path,
      (SELECT since FROM retentionLog WHERE key=path AND state='waiting' AND reason='orphan') AS since,
      CASE
        WHEN EXISTS (SELECT 1 FROM orderCorrection WHERE instr(uploads,value) OR instr(response,value)) THEN 'order'
        WHEN EXISTS (SELECT 1 FROM galleryPhoto WHERE value='gallery/'||galleryId||'/'||id AND ready) THEN 'gallery'
        WHEN EXISTS (SELECT 1 FROM "guest-cart" WHERE instr(content,value))
          OR EXISTS (SELECT 1 FROM "user" WHERE instr(cart,value)) THEN 'cart'
        WHEN EXISTS (SELECT 1 FROM "order" WHERE instr(snapshot,value) OR instr(items,value)) THEN 'order'
        WHEN EXISTS (SELECT 1 FROM galleryPhoto WHERE value='gallery/'||galleryId||'/'||id AND NOT ready AND julianday(created)>julianday('now','-1 hour')) THEN 'pending'
        WHEN EXISTS (SELECT 1 FROM retentionLog WHERE key='grace:'||value AND state='grace' AND since>?) THEN 'grace'
      END AS reason FROM files
  `,
    )
    .bind(JSON.stringify(keys), now - 7 * 86400000)
    .all<{ path: string; reason: string | null; since: number | null }>();
  const reasons = new Map(references.results.map((row) => [row.path, row]));
  const objects = page.objects.map((object) => {
    const uploaded = object.uploaded.getTime();
    const ageDays = Math.max(0, Math.floor((now - uploaded) / 86400000));
    return {
      type: object.key.split("/")[0],
      bytes: object.size,
      ageDays,
      state: inventoryState(object.key, uploaded, now, reasons.get(object.key)),
    };
  });
  return Response.json(
    { objects, next: page.truncated ? page.cursor : null },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
