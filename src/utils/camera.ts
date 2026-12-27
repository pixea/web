import { parse } from "exifr";

const description = ["Make", "Model"];
const settings = ["ISO", "FNumber", "ExposureTime", "FocalLength"];

function cameraFields(values: Record<string, unknown> | undefined) {
  const result: Record<string, string | number> = {};
  for (const key of description) {
    const value = values?.[key];
    if (typeof value === "string" && value.trim())
      result[key] = value.trim().slice(0, 80);
  }
  for (const key of settings) {
    const value = values?.[key];
    if (typeof value === "number" && Number.isFinite(value))
      result[key] = value;
  }
  return result;
}

export const headerBytes = 131072;

export async function camera(data: ArrayBuffer) {
  try {
    return cameraFields(
      await parse(data, { pick: [...description, ...settings], gps: false }),
    );
  } catch {
    return {};
  }
}

export function storedCamera(data?: string) {
  try {
    return data ? cameraFields(JSON.parse(data)) : {};
  } catch {
    return {};
  }
}

export function photoIdentity(photo: R2Object) {
  const format = photo.httpMetadata?.contentType
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  const checksums = photo.checksums.toJSON();
  const checksum =
    photo.customMetadata?.checksum ?? checksums.sha256 ?? checksums.md5;
  if (checksum) return { format, checksum };
  return /^[a-f0-9]{32}-[1-9]\d*$/i.test(photo.etag)
    ? { format, multipartETag: photo.etag }
    : { format, etag: photo.etag };
}
