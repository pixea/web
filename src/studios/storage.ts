import { can } from "@/lib/acl";
import { inventorySql } from "../../retention/storage.mjs";
import { auth } from "@/auth";
import getDb from "@/db";
import { inventoryState } from "@/studios/inventory";
import { getPhotos } from "@/utils/s3";

export async function photoInventory(cursor?: string) {
  if (!can((await auth())?.user, "backOffice")) return;
  const page = await getPhotos().list({ limit: 100, cursor });
  const now = Date.now();
  const keys = page.objects.map((file) => ({
    path: file.key,
    key: file.key.replace(/^(original|thumbnail)\//, ""),
  }));
  const references = await getDb()
    .$client.prepare(inventorySql)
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
  return { objects, next: page.truncated ? page.cursor : null };
}
