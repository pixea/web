import type { Locales } from "@/i18n/locales";

export const archiveLimit = 4_000_000_000;
type FileInfo = { id: string; size: number };

// Use the same immutable gallery order as the server. Keep each ZIP below
// the ZIP32 limit and let particularly large originals download directly.
export function downloadParts(
  photos: FileInfo[],
  token: string,
  revision: number,
  selected?: Set<string>,
) {
  const parts: { indices: number[]; size: number }[] = [];
  for (const [index, p] of photos.entries()) {
    if (selected && !selected.has(p.id)) continue;
    let group = parts.at(-1);
    if (!group || group.size + p.size > archiveLimit) {
      group = { indices: [], size: 0 };
      parts.push(group);
    }
    group.indices.push(index);
    group.size += p.size;
  }
  return parts.map(({ indices, size }, i) => ({
    size,
    count: indices.length,
    href:
      indices.length === 1
        ? "/api/photos/" +
          photos[indices[0]].id +
          "?gallery=" +
          token +
          "&full&download"
        : "/api/gallery/" +
          token +
          "/download?v=" +
          revision +
          "&photos=" +
          indices.join(",") +
          (parts.length > 1 ? "&part=" + (i + 1) : ""),
  }));
}

export function fileSize(bytes: number, locale: Locales) {
  const units = ["B", "kB", "MB", "GB"];
  const index = Math.max(
    0,
    Math.min(units.length - 1, Math.floor(Math.log10(Math.max(bytes, 1)) / 3)),
  );
  return (
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
      bytes / 1000 ** index,
    ) +
    " " +
    units[index]
  );
}

export function photoCount(n: number, locale: Locales) {
  const noun =
    locale === "sk"
      ? n === 1
        ? "fotografia"
        : n >= 2 && n <= 4
          ? "fotografie"
          : "fotografií"
      : n === 1
        ? "photo"
        : "photos";
  return n + " " + noun;
}

export function safeName(name: string) {
  return (
    name.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_").replace(/^[. ]+|[. ]+$/g, "") ||
    "photos"
  );
}

export function entryName(name: string, used: Set<string>) {
  const clean = safeName(name);
  let candidate = clean;
  const dot = clean.lastIndexOf(".");
  const base = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  for (let n = 2; used.has(candidate.toLowerCase()); n++)
    candidate = base + " (" + n + ")" + ext;
  used.add(candidate.toLowerCase());
  return candidate;
}
