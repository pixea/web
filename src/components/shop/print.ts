/** Everything here is in centimetres. The catalogue stores millimetres. */
export type Size = { id: string; short: number; long: number };
type Pixels = { width: number; height: number };

export const toSize = ([a, b]: number[]): Size => ({
  id: a + "x" + b,
  short: Math.min(a, b) / 10,
  long: Math.max(a, b) / 10,
});

export const sizeLabel = ({ short, long }: Size, locale: string) => {
  const number = new Intl.NumberFormat(locale);
  return `${number.format(short)} × ${number.format(long)}`;
};

/** Printed size, turned to match the photo. */
export const printed = (photo: Partial<Pixels>, { short, long }: Size) =>
  (photo.height ?? 0) > (photo.width ?? 0)
    ? { width: short, height: long }
    : { width: long, height: short };

export function quality(photo: Pixels, size: Size) {
  // The photo is cropped to fill the print, so the tighter side decides.
  const dpi =
    Math.min(
      Math.max(photo.width, photo.height) / size.long,
      Math.min(photo.width, photo.height) / size.short,
    ) * 2.54;
  return dpi >= 200 ? "sharp" : dpi >= 100 ? "good" : "soft";
}
