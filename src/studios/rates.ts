import getDb from "@/db";
import type { ShoppingCartItem } from "@/db/validation";
import { sharedGallery } from "./server";
import {
  matchesGrant,
  studioQuote,
  type Grant,
  type Rate,
} from "@/shop/studio-pricing";

export async function currentRate(owner: string) {
  return getDb()
    .$client.prepare(
      "SELECT percent,mode,revision FROM studioRate WHERE photographerId=?",
    )
    .bind(owner)
    .first<Rate>();
}

export async function galleryPricing(items: ShoppingCartItem[]) {
  const grants: Grant[] = [];
  const checked = new Map<string, Awaited<ReturnType<typeof sharedGallery>>>();
  for (const item of items) {
    const files = item.files?.items;
    const path = files?.[0]?.s3Key?.split("/");
    if (
      !item.id ||
      !files?.length ||
      path?.[0] !== "gallery" ||
      path.length !== 3
    )
      continue;
    const id = path[1];
    if (!checked.has(id)) checked.set(id, await sharedGallery(id));
    const current = checked.get(id);
    if (
      !current?.gallery.share ||
      !current.gallery.host ||
      current.gallery.delivery === "selection"
    )
      continue;
    const { gallery, owner } = current;
    const grant: Grant = {
      item: item.id,
      gallery: id,
      share: current.gallery.share,
      host: current.gallery.host,
      revision: gallery.revision,
      owner: owner.userId,
      slug: owner.slug,
      photos: files.map((f) => [f.id, f.size]),
    };
    if (matchesGrant(grant, item)) grants.push(grant);
  }
  return grants.length
    ? studioQuote(getDb().$client, grants)
    : { grants, prices: [] };
}
