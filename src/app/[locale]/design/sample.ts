// Example data for the design preview only. The live shop reads its catalogue.
export type ProductId = "prints" | "canvas" | "panel";
export type Photo = { id: string; src: string; width: number; height: number };
export type Line = {
  id: string;
  product: ProductId;
  photos: Photo[];
  size: string;
  copies: number;
};

export const products: { id: ProductId; image: string; prices: number[] }[] = [
  { id: "prints", image: "/products/photo.jpg", prices: [2, 3, 12, 29] },
  { id: "canvas", image: "/products/canvas.jpg", prices: [15, 18, 35, 69] },
  { id: "panel", image: "/products/panel.jpg", prices: [12, 15, 29, 59] },
];

export const sizes = [
  { id: "10x15", short: 10, long: 15 },
  { id: "13x18", short: 13, long: 18 },
  { id: "30x45", short: 30, long: 45 },
  { id: "60x90", short: 60, long: 90 },
];

export const samplePhotos: Photo[] = [
  { id: "sample-butterfly", src: "/design/butterfly.jpg", width: 2040, height: 1360 },
  { id: "sample-family", src: "/family.jpg", width: 640, height: 427 },
];

export const sampleLine: Line = {
  id: "sample",
  product: "prints",
  photos: samplePhotos,
  size: "10x15",
  copies: 2,
};

export const getSize = (id: string) => sizes.find((s) => s.id === id) ?? sizes[0];

export function unitPrice(product: ProductId, size: string) {
  const index = sizes.findIndex((s) => s.id === size);
  return products.find((p) => p.id === product)?.prices[index] ?? 0;
}

export const printCount = (line: Pick<Line, "photos" | "copies">) =>
  line.photos.length * line.copies;

export const linePrice = (line: Omit<Line, "id">) =>
  unitPrice(line.product, line.size) * printCount(line);

/** Printed size in centimetres, turned to match the photo. */
export function printed(photo: Photo, sizeId: string) {
  const { short, long } = getSize(sizeId);
  return photo.height > photo.width
    ? { width: short, height: long }
    : { width: long, height: short };
}

export function quality(photo: Photo, sizeId: string) {
  const print = printed(photo, sizeId);
  // The photo is cropped to fill the print, so the tighter side decides.
  const dpi =
    Math.min(photo.width / print.width, photo.height / print.height) * 2.54;
  return dpi >= 200 ? "sharp" : dpi >= 100 ? "good" : "soft";
}
