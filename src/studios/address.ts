import { z } from "zod";
import type { Locales } from "@/i18n/locales";

const reserved = new Set(
  "www api shop mail email admin auth account support help cdn static assets app dev test preview staging dashboard payments checkout gallery orders blog ns1 ns2 mx ftp docs status pixea nova".split(
    " ",
  ),
);

export const studioSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/)
  .refine((slug) => !reserved.has(slug) && !slug.startsWith("xn--"));
export const colors = [
  "#315f55",
  "#163f75",
  "#85472d",
  "#72415c",
  "#393b44",
  "#674799",
] as const;
export const brandSchema = z.object({
  name: z.string().trim().min(1).max(64),
  accent: z.enum(colors),
  logo: z
    .string()
    .max(65536)
    .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/)
    .nullable(),
});
export type Brand = z.infer<typeof brandSchema> & { slug: string };
export type Site =
  | { kind: "main" }
  | { kind: "invalid" }
  | { kind: "studio"; slug: string };

export function siteForHost(
  host: string,
  domain: string,
  previewSlug?: string,
): Site {
  const name = host.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (!name || !/^[a-z0-9.-]+$/.test(name)) return { kind: "invalid" };
  const local = name === "localhost" || name.endsWith(".localhost");
  const root = local ? "localhost" : domain.toLowerCase();
  if (name === root || name === "www." + root || name === "127.0.0.1")
    return { kind: "main" };
  const preview = name.endsWith(".workers.dev");
  if (preview && !previewSlug) return { kind: "main" };
  if (!preview && !name.endsWith("." + root)) return { kind: "invalid" };
  const slug = studioSlug.safeParse(
    preview ? previewSlug : name.slice(0, -root.length - 1),
  );
  return slug.success
    ? { kind: "studio", slug: slug.data }
    : { kind: "invalid" };
}

export function clientPath(locale: Locales, token: string) {
  return "/" + locale + "/gallery/" + encodeURIComponent(token);
}

export function clientLink(
  origin: string,
  locale: Locales,
  token: string,
  slug?: string,
) {
  const url = new URL(clientPath(locale, token), origin);
  if (slug) {
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1")
      url.hostname = slug + ".localhost";
    else if (!url.hostname.endsWith(".workers.dev"))
      url.hostname = slug + "." + url.hostname.replace(/^www\./, "");
  }
  return url.href;
}
