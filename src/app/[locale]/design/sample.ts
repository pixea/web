// Example data for the design preview only. The live shop reads its catalogue.
import type { Shipping } from "@/shop/model";
import type { Size } from "@/components/shop/print";

export type ProductId = "prints" | "canvas" | "panel" | "magnet";
export type Photo = {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
  copies?: number;
};
export type Line = {
  id: string;
  product: ProductId;
  photos: Photo[];
  size: string;
};

export const products: { id: ProductId; image: string; prices: number[] }[] = [
  { id: "prints", image: "/products/photo.jpg", prices: [2, 3, 12, 29] },
  { id: "canvas", image: "/products/canvas.jpg", prices: [15, 18, 35, 69] },
  { id: "magnet", image: "/products/photo.jpg", prices: [2, 3, 12, 29] },
  { id: "panel", image: "/products/panel.jpg", prices: [12, 15, 29, 59] },
];

export const sizes: Size[] = [
  { id: "10x15", short: 10, long: 15 },
  { id: "13x18", short: 13, long: 18 },
  { id: "30x45", short: 30, long: 45 },
  { id: "60x90", short: 60, long: 90 },
];

export const samplePhotos: Photo[] = [
  {
    id: "sample-butterfly",
    name: "butterfly.jpg",
    src: "/design/butterfly.jpg",
    width: 2040,
    height: 1360,
  },
  {
    id: "sample-family",
    name: "family.jpg",
    src: "/family.jpg",
    width: 1920,
    height: 1282,
  },
];

export const sampleLine: Line = {
  id: "sample",
  product: "prints",
  photos: samplePhotos,
  size: "10x15",
};

export const getSize = (id: string) =>
  sizes.find((s) => s.id === id) ?? sizes[0];

export function unitPrice(product: ProductId, size: string) {
  const index = sizes.findIndex((s) => s.id === size);
  return products.find((p) => p.id === product)?.prices[index] ?? 0;
}

export const printCount = (line: Pick<Line, "photos">) =>
  line.photos.reduce((sum, photo) => sum + (photo.copies ?? 1), 0);

export const linePrice = (line: Omit<Line, "id">) =>
  unitPrice(line.product, line.size) * printCount(line);

// Prices are made up. The live shop reads the real ones from its settings.
export const delivery: Shipping = {
  personal: { fee: 0, collection: 0 },
  locations: [{ id: "Po dohode", label: "Po dohode" }],
  recipientRequired: true,
  zbox: { fee: 369, collection: 200 },
  courier: { fee: 492, collection: 200 },
  points: [
    { id: "1", label: "Z-BOX Giraltovce, Dukelská" },
    { id: "2", label: "Z-BOX Prešov, Hlavná" },
  ],
  suggestions: [],
  transfer: true,
};
