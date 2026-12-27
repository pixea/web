import type { OrderItemFilePayload } from "@/db/validation";

export function editorPhoto(file: OrderItemFilePayload): OrderItemFilePayload {
  const { width, height } = file.metadata ?? {};
  return {
    ...file,
    metadata:
      typeof width === "number" && typeof height === "number"
        ? { width, height }
        : undefined,
  };
}

export function photoFit(
  metadata: Record<string, unknown> | undefined,
  dimensions: number[],
) {
  const { width, height } = metadata ?? {};
  const [a, b] = dimensions;
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    ![width, height, a, b].every((n) => Number.isFinite(n) && n > 0)
  )
    return;

  const [mmWidth, mmHeight] = width >= height === a >= b ? [a, b] : [b, a];
  const pixelsPerMm = Math.min(width / mmWidth, height / mmHeight);
  const ppi = pixelsPerMm * 25.4;
  const overflowX = Math.max(
    0,
    Math.min(width - 1, Math.round(width - pixelsPerMm * mmWidth)),
  );
  const overflowY = Math.max(
    0,
    Math.min(height - 1, Math.round(height - pixelsPerMm * mmHeight)),
  );
  return {
    overflowX,
    overflowY,
    width,
    height,
    ppi: Math.round(ppi),
    soft: ppi < 200,
    trimX: Math.round(overflowX / 2),
    trimY: Math.round(overflowY / 2),
  };
}

export type PhotoFit = NonNullable<ReturnType<typeof photoFit>>;

export function sharperSize<T extends { dimensions: number[] }>(
  metadata: Record<string, unknown> | undefined,
  size: number[],
  options: T[],
) {
  const long = Math.max(...size);
  const short = Math.min(...size);
  return options
    .filter(({ dimensions }) => {
      const length = Math.max(...dimensions);
      return (
        length < long &&
        Math.min(...dimensions) * long === length * short &&
        photoFit(metadata, dimensions)?.soft === false
      );
    })
    .sort((a, b) => Math.max(...b.dimensions) - Math.max(...a.dimensions))[0];
}

/** How much paper a strip of the photo takes up. */
export const toCm = (pixels: number, fit?: PhotoFit) =>
  Math.round((pixels / (fit?.ppi || 1)) * 25.4) / 10;

export type Crop = { x: number; y: number };
export const centered: Crop = { x: 50, y: 50 };

export function cropArea(fit: PhotoFit, offset: Crop = centered) {
  const horizontal = fit.overflowX;
  const vertical = fit.overflowY;
  const left = Math.round((horizontal * offset.x) / 100);
  const top = Math.round((vertical * offset.y) / 100);
  const right = horizontal - left;
  const bottom = vertical - top;
  return {
    left,
    top,
    right,
    bottom,
    width: fit.width - horizontal,
    height: fit.height - vertical,
    inset: `${(100 * top) / fit.height}% ${(100 * right) / fit.width}% ${(100 * bottom) / fit.height}% ${(100 * left) / fit.width}%`,
  };
}

export function printCrop(
  file: { metadata?: Record<string, unknown>; crop?: Crop },
  size: number[],
  locale: string,
) {
  const fit = photoFit(file.metadata, size);
  if (!file.crop || !fit || !(fit.trimX || fit.trimY)) return;
  const { left, top, width, height } = cropArea(fit, file.crop);
  return locale === "sk"
    ? `Orez zľava ${left} px, zhora ${top} px · výrez ${width} × ${height} px`
    : `Crop from left ${left} px, top ${top} px · print area ${width} × ${height} px`;
}
