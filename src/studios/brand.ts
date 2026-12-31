"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import getDb from "@/db";
import { photographers } from "@/db/schema";
import { photographer } from "@/studios/server";
import { getPhotos } from "@/utils/s3";

const reserved = new Set(
  "pixea www shop app api admin auth account help cdn assets image images mail smtp imap pop ns1 ns2 dev test staging preview beta gallery galleries studio support blog orders static status".split(
    " ",
  ),
);

export async function saveStudio(_: string, form: FormData) {
  const owner = await photographer();
  if (!owner) return "invalid";
  const name = String(form.get("name") ?? "").trim();
  const slug =
    owner.slug ??
    String(form.get("slug") ?? "")
      .trim()
      .toLowerCase();
  const accent = String(form.get("accent") ?? "");
  if (!name || name.length > 60 || !/^#[a-f0-9]{6}$/i.test(accent))
    return "invalid";
  if (
    slug &&
    (!/^[a-z][a-z0-9-]{1,28}[a-z0-9]$/.test(slug) ||
      slug.includes("--") ||
      reserved.has(slug))
  )
    return "taken";
  const logo = form.get("logo");
  let key = form.get("remove") ? null : owner.logo;
  if (logo instanceof File && logo.size) {
    if (logo.size > 500000 || !["image/png", "image/jpeg"].includes(logo.type))
      return "logo";
    const image = await getCloudflareContext()
      .env.IMAGES?.input(logo.stream())
      .transform({ fit: "scale-down", width: 280, height: 96 })
      .output({ format: "image/png", anim: false })
      .catch(() => undefined);
    if (image?.contentType() !== "image/png") return "logo";
    key = "studio/" + crypto.randomUUID();
    await getPhotos().put(key, await image.response().arrayBuffer(), {
      httpMetadata: { contentType: "image/png" },
    });
  }
  try {
    const result = await getDb()
      .update(photographers)
      .set({ slug: slug || null, name, accent, logo: key })
      .where(
        and(
          eq(photographers.userId, owner.userId),
          eq(photographers.enabled, true),
          owner.slug
            ? eq(photographers.slug, owner.slug)
            : isNull(photographers.slug),
        ),
      )
      .run();
    if (!result.meta.changes) return "invalid";
  } catch {
    return "taken";
  }
  revalidatePath("/[locale]/gallery/manage", "page");
  return "saved";
}
