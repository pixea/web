"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { activeStudio } from "@/db/roles";
import getDb from "@/db";
import { photographers } from "@/db/schema";
import { colour, fonts, homepage, type Typography } from "./identity";
import { inspectHomepage } from "./website";
import { photographer } from "@/studios/server";
import { getPhotos } from "@/utils/s3";

const reserved = new Set(
  "pixea www shop app api admin auth account help cdn assets image images mail smtp imap pop ns1 ns2 dev test staging preview beta gallery galleries studio support blog orders static status".split(
    " ",
  ),
);

export async function suggestBrand(input: string) {
  const owner = await photographer();
  if (!owner || typeof input !== "string" || !homepage(input)) return;
  try {
    const { ORDER_LIMIT } = getCloudflareContext().env;
    if (
      !ORDER_LIMIT ||
      !(await ORDER_LIMIT.limit({ key: "brand:" + owner.userId })).success
    )
      return;
    return await inspectHomepage(input);
  } catch {
    return;
  }
}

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
  const background =
    String(form.get("background") ?? owner.background ?? "") || null;
  const typography = String(
    form.get("typography") ?? owner.typography ?? "modern",
  ) as Typography;
  const tagline =
    String(form.get("tagline") ?? owner.tagline ?? "").trim() || null;
  const input = String(form.get("website") ?? owner.website ?? "").trim();
  const website = input ? homepage(input) : null;
  if (
    !name ||
    name.length > 60 ||
    !colour.test(accent) ||
    (background && !colour.test(background)) ||
    !fonts.includes(typography) ||
    (tagline && tagline.length > 100) ||
    (input && !website)
  )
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
      .set({
        slug: slug || null,
        name,
        accent,
        background,
        typography,
        tagline,
        website,
        logo: key,
      })
      .where(
        and(
          eq(photographers.userId, owner.userId),
          activeStudio,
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
