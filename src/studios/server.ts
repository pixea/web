import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { eq, and, or, inArray, gt } from "drizzle-orm";
import { auth } from "@/auth";
import db from "@/db";
import { studios, galleries, users } from "@/db/schema";
import { siteForHost, type Brand } from "./address";

export const requestSite = cache(async () => {
  const host = (await headers()).get("host") ?? "";
  const domain = process.env.PIXEA_STUDIO_DOMAIN || "pixea.sk";
  const site = siteForHost(host, domain, process.env.PIXEA_STUDIO_PREVIEW);
  const local = /^(?:localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const preview = host.endsWith(".workers.dev");
  return {
    site,
    preview: preview && process.env.PIXEA_PREVIEW_GALLERIES === "1",
    origin: local
      ? "http://" + host
      : preview
        ? "https://" + host
        : "https://" + domain,
  };
});

const allowed = or(eq(users.photographer, true), eq(users.role, "admin"));
const brand = {
  id: studios.id,
  slug: studios.slug,
  name: studios.name,
  logo: studios.logo,
  accent: studios.accent,
};
export const studioForSite = cache(async () => {
  const { site } = await requestSite();
  if (site.kind === "invalid") notFound();
  if (site.kind === "main") return null;
  const [studio] = await db()
    .select(brand)
    .from(studios)
    .innerJoin(users, eq(users.id, studios.owner))
    .where(and(eq(studios.slug, site.slug), allowed));
  if (!studio) notFound();
  return studio;
});
export const photographer = cache(async () => {
  if ((await requestSite()).site.kind !== "main") notFound();
  const user = (await auth())?.user;
  if (!user?.id || (!user.photographer && user.role !== "admin")) notFound();
  return user.id;
});
export async function ownedGallery(id: string) {
  const author = await photographer();
  return db().query.galleries.findFirst({
    where: and(eq(galleries.id, id), eq(galleries.author, author)),
  });
}
export function studioForOwner(owner: string) {
  return db().query.studios.findFirst({ where: eq(studios.owner, owner) });
}

// All public reads and print requests share the same capability and host checks.
export async function sharedGallery(token: string) {
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return;
  const { site, preview } = await requestSite();
  if (site.kind === "invalid") return;
  const [entry] = await db()
    .select({
      gallery: galleries,
      studio: brand,
      percent: users.galleryDiscount,
    })
    .from(galleries)
    .innerJoin(users, eq(users.id, galleries.author))
    .leftJoin(
      studios,
      and(
        eq(studios.id, galleries.studioId),
        eq(studios.owner, galleries.author),
      ),
    )
    .where(
      and(eq(galleries.token, token), eq(galleries.shared, true), allowed),
    );
  if (!entry) return;
  const { gallery, studio } = entry;
  if (gallery.studioId && !studio) return;
  if (site.kind === "studio" ? studio?.slug !== site.slug : studio && !preview)
    return;
  return { gallery, studio, percent: entry.percent };
}
export function publicBrand(s: Brand): Brand {
  return { name: s.name, accent: s.accent, logo: s.logo, slug: s.slug };
}

// Re-read active partner terms for the editor, bag and final submission.
// No gallery token, discount or list of eligible files comes from checkout.
export async function galleryOffers(ids: string[]) {
  const offers = new Map<
    string,
    { studioId: string | null; percent: number; originals: Map<string, string> }
  >();
  for (let offset = 0; offset < ids.length; offset += 50) {
    const rows = await db()
      .select({
        id: galleries.id,
        studioId: galleries.studioId,
        photos: galleries.photos,
        percent: users.galleryDiscount,
      })
      .from(galleries)
      .innerJoin(users, eq(users.id, galleries.author))
      .where(
        and(
          inArray(galleries.id, ids.slice(offset, offset + 50)),
          eq(galleries.shared, true),
          allowed,
          gt(users.galleryDiscount, 0),
        ),
      );
    for (const g of rows)
      offers.set(g.id, {
        studioId: g.studioId,
        percent: g.percent,
        originals: new Map(g.photos.map((p) => [p.id, p.s3Key])),
      });
  }
  return offers;
}
