export type Photo = {
  id: string;
  name: string;
  size: number;
  section?: string | null;
};
export const capacity = 500;
export const maxBytes = 20_000_000;
export const formats = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
];
export const keyFor = (gallery: string, id: string) =>
  "gallery/" + gallery + "/" + id;
/** The preview with a watermark. It is cleaned up with its photo. */
export const markedKey = (gallery: string, id: string) =>
  "marked/" + keyFor(gallery, id);

export function printLimit(
  count: number,
  { min = 1, max = Infinity }: { min?: number; max?: number },
) {
  if (count < min || count > max) return { min, max };
}

export function selectPhotos(photos: Photo[], selection: string | null) {
  if (selection === null) return photos;
  if (!/^\d{1,3}(,\d{1,3}){0,499}$/.test(selection)) return;
  const indexes = selection.split(",").map(Number);
  if (
    !indexes.every(
      (index, i) => index < photos.length && (!i || index > indexes[i - 1]),
    )
  )
    return;
  return indexes.map((index) => photos[index]);
}

export function splitDelivery(photos: Photo[]) {
  const parts: { photos: Photo[]; size: number }[] = [];
  for (const photo of photos) {
    let part = parts.at(-1);
    if (
      !part ||
      part.photos.length === 100 ||
      part.size + photo.size > 1_000_000_000
    ) {
      part = { photos: [], size: 0 };
      parts.push(part);
    }
    part.photos.push(photo);
    part.size += photo.size;
  }
  return parts;
}

/** What a client may do. A watermark would be pointless next to originals or
 *  prints without one. */
export function clientMay({
  allowDownload,
  allowPrint,
  watermark,
}: {
  allowDownload: boolean;
  allowPrint: boolean;
  watermark: boolean;
}) {
  return {
    download: allowDownload && !watermark,
    print: allowPrint && !watermark,
  };
}
