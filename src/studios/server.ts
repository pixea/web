import { studioSite } from "./hosts";
import { caller } from "@/lib/request-actor";
import { createHmac } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, asc, eq, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { activeStudio } from "@/db/roles";
import getDb from "@/db";
import { galleries, galleryPhotos, photographers } from "@/db/schema";
import { photographerProfile } from "./gallery-list";
import { uuidV4 } from "@/utils/uuid";

export async function site() {
  const host = (await headers()).get("host")?.toLowerCase();
  return studioSite(
    host,
    process.env.PIXEA_ENVIRONMENT,
    process.env.PIXEA_MAIL_ORIGIN,
  );
}

export async function studioUser() {
  const { root, host } = await site();
  if (root !== host) return;
  return (await auth())?.user;
}

export async function photographer() {
  return photographerProfile(getDb(), await studioUser());
}

export async function managedGallery(id: string) {
  if (!uuidV4.test(id)) return;
  const owner = await photographer();
  if (!owner) return;
  const gallery = await getDb().query.galleries.findFirst({
    where: and(
      eq(galleries.id, id),
      eq(galleries.photographerId, owner.userId),
    ),
  });
  if (gallery && (gallery.expiresAt === null || gallery.expiresAt > Date.now()))
    return { gallery, owner };
}

export function invitation(gallery: typeof galleries.$inferSelect) {
  if (
    (gallery.expiresAt !== null && gallery.expiresAt <= Date.now()) ||
    !gallery.share ||
    !gallery.host
  )
    return;
  return createHmac("sha256", process.env.AUTH_SECRET!)
    .update(gallery.id + "." + gallery.host + "." + gallery.share)
    .digest("base64url");
}

export function guestInvitation(
  grantId: string,
  gallery: typeof galleries.$inferSelect,
) {
  return createHmac("sha256", process.env.AUTH_SECRET!)
    .update("guest-gallery:" + grantId + ":" + gallery.id + ":" + gallery.share)
    .digest("base64url");
}

export async function sharedGallery(id: string, key?: string) {
  if (!uuidV4.test(id)) return;
  const actor = caller.getStore();
  if (actor && !actor.session?.user.id && !actor.guestConnection) return;
  const secret = actor
    ? undefined
    : (key ?? (await cookies()).get("gallery-" + id)?.value);
  if (!actor && (!secret || !/^[\w-]{43}$/.test(secret))) return;
  const { host, root } = await site();
  const gallery = await getDb().query.galleries.findFirst({
    where: eq(galleries.id, id),
  });
  if (!gallery || gallery.host !== host || !invitation(gallery)) return;
  if (actor?.guestConnection) {
    // An explicit grant in this browser, bound to the exact live invitation.
    if (
      !(await getDb()
        .$client.prepare(
          "SELECT 1 FROM mcpDraft WHERE grantId=? AND topic=? AND payload=? AND expires>?",
        )
        .bind(
          actor.guestConnection,
          "invitation:" + id,
          guestInvitation(actor.guestConnection, gallery),
          Date.now(),
        )
        .first())
    )
      return;
  } else if (actor) {
    // Recipients must have opened this exact live invitation while signed in.
    if (
      !(await getDb()
        .$client.prepare(
          "SELECT 1 FROM galleryRecipient WHERE galleryId=? AND userId=? AND invitation=?",
        )
        .bind(id, actor.session!.user.id!, gallery.share)
        .first())
    )
      return;
  } else if (invitation(gallery) !== secret) return;
  const owner = await getDb().query.photographers.findFirst({
    where: and(eq(photographers.userId, gallery.photographerId), activeStudio),
  });
  if (
    owner &&
    (host === root || (owner.slug && host === owner.slug + "." + root))
  ) {
    return { gallery, owner };
  }
}

export async function managedPhotos(id: string) {
  const all = await getDb()
    .select()
    .from(galleryPhotos)
    .where(
      and(
        eq(galleryPhotos.galleryId, id),
        sql`(ready=1 or julianday(created)>julianday('now','-1 hour'))`,
      ),
    )
    .orderBy(galleryPhotos.created, galleryPhotos.id);
  const edits = all.filter((row) => row.sourceId);
  const rows = all.filter((row) => !row.sourceId);
  const photos = rows.filter((row) => row.ready);
  const pending = rows.filter((row) => !row.ready);
  return { rows, photos, pending, edits };
}

export function originals(id: string) {
  return getDb()
    .select({
      id: galleryPhotos.id,
      name: galleryPhotos.name,
      size: galleryPhotos.size,
    })
    .from(galleryPhotos)
    .where(
      and(
        eq(galleryPhotos.galleryId, id),
        eq(galleryPhotos.ready, true),
        sql`(${galleryPhotos.sourceId} is not null) = exists(select 1 from gallery g where g.id=${galleryPhotos.galleryId} and g.delivery='delivered')`,
      ),
    )
    .orderBy(asc(galleryPhotos.created), asc(galleryPhotos.id));
}

export async function publicStudio() {
  const { host, root } = await site();
  if (!host?.endsWith("." + root)) return;
  const slug = host.slice(0, -root.length - 1);
  if (!/^[a-z][a-z0-9-]{1,28}[a-z0-9]$/.test(slug)) return;
  return getDb().query.photographers.findFirst({
    columns: {
      name: true,
      accent: true,
      background: true,
      typography: true,
      tagline: true,
      website: true,
      logo: true,
    },
    where: and(eq(photographers.slug, slug), activeStudio),
  });
}
