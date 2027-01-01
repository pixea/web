import { createHash } from "node:crypto";
import type { ShoppingCartItem } from "@/db/validation";
import { studioAccess } from "../db/permissions.ts";
import { reduction } from "./customer-prices.ts";
import type { Line, Saving } from "./model";

export type StudioMode = "margin" | "client";
export type Rate = { percent: number; mode: StudioMode; revision: string };
export type Grant = {
  item: string;
  owner: string;
  gallery: string;
  share: string;
  host: string;
  slug: string | null;
  revision: number;
  photos: [string, number][];
};
export type StudioPrice = Rate & {
  item: string;
  owner: string;
  gallery: string;
};
export type StudioQuote = { grants: Grant[]; prices: StudioPrice[] };

export const studioGrant = (gallery: {
  id: string;
  share: string | null;
  host: string | null;
  photographerId: string;
}) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        gallery.id,
        gallery.share,
        gallery.host,
        gallery.photographerId,
      ]),
    )
    .digest("hex");

// A grant must still describe every file on the original cart line.
export function matchesGrant(grant: Grant, item?: ShoppingCartItem) {
  const files = item?.files?.items;
  if (!files?.length || grant.photos.length !== files.length) return false;
  const proof = studioGrant({
    id: grant.gallery,
    host: grant.host,
    share: grant.share,
    photographerId: grant.owner,
  });
  return files.every(
    (file, i) =>
      file.s3Key === "gallery/" + grant.gallery + "/" + file.id &&
      file.metadata?.studioGrant === proof &&
      grant.photos[i][0] === file.id &&
      grant.photos[i][1] === file.size,
  );
}

// Use the same query when showing prices and in the conditional order INSERT.
// Only whole lines from one live invitation qualify, including after AI edits.
export const studioSnapshot = `SELECT json_group_array(json_object(
  'item',item,'owner',owner,'gallery',galleryId,'percent',percent,'mode',mode,'revision',rateRevision
)) FROM (
  SELECT j.value ->> '$.item' item,p.userId owner,g.id galleryId,r.percent,r.mode,r.revision rateRevision
  FROM json_each(?) j
  JOIN gallery g ON g.id=(j.value ->> '$.gallery')
  JOIN photographer p ON p.userId=g.photographerId
  JOIN studioRate r ON r.photographerId=p.userId
  WHERE g.photographerId=(j.value ->> '$.owner') AND p.slug IS (j.value ->> '$.slug')
    AND g.share=(j.value ->> '$.share') AND g.host=(j.value ->> '$.host')
    AND g.revision=(j.value ->> '$.revision') AND coalesce(g.delivery,'free')!='selection'
    AND (g.expiresAt IS NULL OR g.expiresAt>unixepoch('subsec')*1000)
    AND ${studioAccess}
    AND json_array_length(j.value,'$.photos')>0
    AND NOT EXISTS (
      SELECT 1 FROM json_each(j.value,'$.photos') f
      LEFT JOIN galleryPhoto a ON a.id=json_extract(f.value,'$[0]') AND a.galleryId=g.id
      WHERE a.id IS NULL OR a.ready!=1 OR a.size IS NOT json_extract(f.value,'$[1]')
        OR (a.sourceId IS NOT NULL)!=(coalesce(g.delivery,'free')='delivered')
    )
  ORDER BY j.key
)`;

export async function studioQuote(
  db: D1Database,
  grants: Grant[],
): Promise<StudioQuote> {
  if (!grants.length) return { grants, prices: [] };
  const row = await db
    .prepare("SELECT (" + studioSnapshot + ") AS rates")
    .bind(JSON.stringify(grants))
    .first<{ rates: string }>();
  if (!row) throw Error("Unable to read studio rates");
  return { grants, prices: JSON.parse(row.rates) };
}

export function allocateStudio(lines: Line[], prices: StudioPrice[]) {
  const rates = new Map(prices.map((p) => [p.item, p]));
  const used = new Map<string, number>();
  const margins: {
    itemId: string;
    photographerId: string;
    galleryId: string;
    percent: number;
    base: number;
    cents: number;
  }[] = [];
  const percentages = new Set<number>();
  let eligible = 0,
    cents = 0;
  const priced = lines.map((line) => {
    const rate = rates.get(line.item.id);
    if (!rate) return line;
    const base = line.cents;
    const previous = used.get(rate.owner) ?? 0;
    const amount = reduction(base, rate.percent, previous);
    used.set(rate.owner, previous + base);
    if (rate.mode === "margin") {
      if (amount)
        margins.push({
          itemId: line.item.id,
          photographerId: rate.owner,
          galleryId: rate.gallery,
          percent: rate.percent,
          base,
          cents: amount,
        });
      return line;
    }
    eligible += base;
    percentages.add(rate.percent);
    cents += amount;
    if (!amount) return line;
    const net = base - amount;
    return {
      ...line,
      beforeReward: base,
      galleryPercent: rate.percent,
      cents: net,
      item: { ...line.item, price: net / 100 },
    };
  });
  const reward: Saving | undefined = cents
    ? {
        source: "gallery",
        reason: "studio",
        eligible,
        cents,
        ...(percentages.size === 1 && { percent: [...percentages][0] }),
      }
    : undefined;
  return { lines: priced, reward, margins };
}
