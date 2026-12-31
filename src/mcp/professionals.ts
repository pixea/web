import { z } from "zod";
import getDb from "@/db";
import { auth } from "@/auth";
import { managedGallery, originals, photographer } from "@/studios/server";
import { listGalleries } from "@/studios/gallery-list";
import { createGallery, manage } from "@/app/[locale]/gallery/actions";
import { saveStudio } from "@/app/[locale]/gallery/manage/brand";
import { capacity } from "@/studios/delivery";
import { attachment, fetchPhoto, upload } from "./upload";
import { card, form, page, revision, required, tool } from "./tools";

const galleryId = z.uuid();
const mutation = { galleryId, revision };
const days = z.int().min(1).max(365);
async function describe(id: string) {
  const { gallery } = required(await managedGallery(id));
  const { title, retentionDays, expiresAt, coverId, revision, share } = gallery;
  return {
    galleryId: id,
    title,
    retentionDays,
    expiresAt,
    coverId,
    revision,
    shared: !!share,
  };
}
export const professionalTools = [
  tool(
    "list_galleries",
    "List your own private, shared and expired galleries.",
    { page },
    "read",
    async (a) => {
      const result = required(
        await listGalleries(getDb(), (await auth())?.user, a.page),
      );
      return {
        galleries: result.galleries.map((g) =>
          g.status === "expired"
            ? { title: g.title, status: g.status, expiresAt: g.expiresAt }
            : g,
        ),
        nextPage: result.nextPage,
      };
    },
    card,
  ),
  tool(
    "studio",
    "Read approved studio branding, URL and capacity.",
    {},
    "read",
    async () => {
      const { name, slug, accent, logo } = required(await photographer());
      return { name, slug, accent, hasLogo: !!logo, capacity };
    },
  ),
  tool(
    "save_studio",
    "Update studio name, fixed subdomain, accent and optional logo.",
    {
      name: z.string().min(1).max(60),
      slug: z.string().optional(),
      accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      file: attachment.optional(),
      removeLogo: z.boolean().optional(),
    },
    "review",
    async (a) =>
      saveStudio(
        "",
        form({
          name: a.name,
          slug: a.slug,
          accent: a.accent,
          remove: a.removeLogo ? "yes" : null,
          logo: a.file && (await fetchPhoto(a.file, 500000)),
        }),
      ),
    {
      attachment: true,
      review: async (a) => ({
        ...a,
        file: a.file?.file_name ?? (a.file ? "Replace logo" : undefined),
      }),
    },
  ),
  tool(
    "create_gallery",
    "Create a private gallery with retention in days.",
    { title: z.string().trim().min(1).max(100), days: days.default(90) },
    "edit",
    async (a) => createGallery(form(a)),
  ),
  tool(
    "gallery",
    "Inspect a managed gallery with cover, capacity, revision and protected downloads.",
    { galleryId, page },
    "read",
    async (a, c) => {
      const g = await describe(a.galleryId);
      const photos = await originals(a.galleryId);
      return {
        ...g,
        capacity,
        count: photos.length,
        photos: photos.slice((a.page - 1) * 40, a.page * 40).map((p) => ({
          ...p,
          download:
            c.origin +
            "/api/gallery/" +
            a.galleryId +
            "?owner=1&v=" +
            g.revision +
            "&photo=" +
            p.id,
        })),
      };
    },
  ),
  tool(
    "upload_photo",
    "Add an original to a private gallery. Omit file to open the private Pixea uploader.",
    { galleryId, file: attachment.optional() },
    "edit",
    async (a, c) =>
      upload(c, { kind: "gallery", galleryId: a.galleryId }, a.file),
    { attachment: true },
  ),
  tool(
    "edit_gallery",
    "Rename or set the cover of a private gallery.",
    {
      ...mutation,
      operation: z.enum(["rename", "cover"]),
      title: z.string().optional(),
      photo: galleryId.optional(),
    },
    "edit",
    async (a) => {
      await manage(a.galleryId, a.revision, form(a));
      const next = await describe(a.galleryId);
      return next.revision === a.revision + 1 ? next : false;
    },
  ),
  tool(
    "manage_gallery",
    "Share, stop sharing, remove a photo or extend expiry. Copy private invite links only from Pixea.",
    {
      ...mutation,
      operation: z.enum(["share", "stop", "remove", "extend"]),
      photo: galleryId.optional(),
      extra: days.optional(),
      deadline: z.int().optional(),
    },
    "review",
    async (a, c) => {
      await manage(a.galleryId, a.revision, form(a));
      const next = await describe(a.galleryId);
      return next.revision === a.revision + 1
        ? { ...next, manageAt: c.origin + "/en/gallery/manage/" + a.galleryId }
        : false;
    },
    {
      review: async (a) => ({
        gallery: await describe(a.galleryId),
        change: a,
      }),
    },
  ),
];
