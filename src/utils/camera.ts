import { parse } from "exifr";

// Never persist a raw EXIF block, GPS, serial numbers or author fields.
export async function camera(data: ArrayBuffer) {
  try {
    const values = await parse(data, {
      pick: ["Make", "Model", "ISO", "FNumber", "ExposureTime", "FocalLength"],
      gps: false,
    });
    const result: Record<string, string | number> = {};
    for (const key of [
      "Make",
      "Model",
      "ISO",
      "FNumber",
      "ExposureTime",
      "FocalLength",
    ]) {
      const value = values?.[key];
      if (typeof value === "number" && Number.isFinite(value))
        result[key] = value;
      if ((key === "Make" || key === "Model") && typeof value === "string")
        result[key] = value.trim().slice(0, 80);
    }
    return result;
  } catch {
    return {};
  }
}
