"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq, isNull } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { readStyles, styleRequest, type StyleResult } from "./style-options";
import { revalidatePath } from "next/cache";
import { activeStudio } from "@/db/roles";
import getDb from "@/db";
import { photographers } from "@/db/schema";
import { colour, homepage } from "./identity";
import { fonts, type Typography } from "./fonts";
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
    const data = await inspectHomepage(input);
    if (data) {
      const { name, tagline, colours, typography } = data;
      return { name, tagline, colours, typography };
    }
  } catch {
    return;
  }
}

async function normalizedLogo(file: File) {
  if (
    !file.size ||
    file.size > 500000 ||
    !["image/png", "image/jpeg"].includes(file.type)
  )
    return;
  const image = await getCloudflareContext()
    .env.IMAGES?.input(file.stream())
    .transform({ fit: "scale-down", width: 280, height: 96 })
    .output({ format: "image/png", anim: false })
    .catch(() => undefined);
  if (image?.contentType() !== "image/png") return;
  return image.response().arrayBuffer();
}

// Only this explicit action contacts the model. Never accept a storage key,
// user id, image URL or arbitrary prompt from the client.
export async function suggestStyles(form: FormData): Promise<StyleResult> {
  const owner = await photographer();
  // Keep the failure stage visible in protected preview network checks.
  // Never send provider payloads, errors or account identifiers to the client.
  const unavailable = (
    stage: "access" | "configuration" | "request" | "result" | "provider",
    status?: number,
  ) => ({
    error: "unavailable" as const,
    ...(process.env.PIXEA_ENVIRONMENT === "preview" && { stage, status }),
  });
  if (!owner || !(form instanceof FormData)) return unavailable("access");
  const raw = String(form.get("website") ?? "").trim();
  const origin = raw ? homepage(raw) : undefined;
  const name = String(form.get("name") ?? "").trim();
  const file = form.get("logo");
  const saved = form.get("savedLogo") === "1";
  if (raw && !origin) return { error: "website" };
  if (name.length > 60 || (!origin && !file && !saved) || (file && saved))
    return { error: "source" };
  if (file && !(file instanceof File)) return { error: "logo" };
  const key = process.env.OPENAI_API_KEY;
  if (!key) return unavailable("configuration");
  try {
    const { ORDER_LIMIT } = getCloudflareContext().env;
    if (!ORDER_LIMIT) return unavailable("configuration");
    if (
      !(await ORDER_LIMIT.limit({ key: "studio-ai:" + owner.userId })).success
    )
      return { error: "limited" };

    let bytes: ArrayBuffer | undefined;
    if (file instanceof File) {
      bytes = await normalizedLogo(file);
    } else if (saved && owner.logo?.startsWith("studio/")) {
      const object = await getPhotos().get(owner.logo);
      if (
        object &&
        object.size <= 500000 &&
        object.httpMetadata?.contentType === "image/png"
      )
        bytes = await object.arrayBuffer();
    }
    if ((saved || file) && !bytes?.byteLength) return { error: "logo" };
    const hints = origin
      ? await inspectHomepage(origin).catch(() => undefined)
      : undefined;
    const site =
      hints &&
      (hints.name ||
        hints.tagline ||
        hints.colours.length ||
        hints.typography ||
        hints.headings.length)
        ? hints
        : undefined;
    if (!site && !bytes) return { error: "website" };
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        authorization: "Bearer " + key,
        "content-type": "application/json",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(
        styleRequest({
          locale: (await getLocale()) === "sk" ? "sk" : "en",
          name,
          logo: bytes ? Buffer.from(bytes).toString("base64") : undefined,
          site,
        }),
      ),
    });
    if (response.status === 429) return { error: "limited" };
    if (!response.ok) return unavailable("provider", response.status);
    const options = readStyles(await response.json(), name, site?.typography);
    if (!options) return unavailable("result");
    return {
      options,
      logo: !!bytes,
      website: site && origin ? new URL(origin).hostname : null,
    };
  } catch {
    return unavailable("request");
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
  const line = (key: "phone" | "signature") =>
    String(form.get(key) ?? owner[key] ?? "").trim() || null;
  const phone = line("phone");
  const signature = line("signature");
  const input = String(form.get("website") ?? owner.website ?? "").trim();
  const website = input ? homepage(input) : null;
  if (
    !name ||
    name.length > 60 ||
    !colour.test(accent) ||
    (background && !colour.test(background)) ||
    !fonts.includes(typography) ||
    (tagline && tagline.length > 100) ||
    (phone && !/^\+?[\d ()/-]{6,32}$/.test(phone)) ||
    (signature && signature.length > 300) ||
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
    const bytes = await normalizedLogo(logo);
    if (!bytes) return "logo";
    key = "studio/" + crypto.randomUUID();
    await getPhotos().put(key, bytes, {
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
        phone,
        signature,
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
