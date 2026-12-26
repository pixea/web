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
  return {
    width,
    height,
    ppi: Math.round(ppi),
    soft: ppi < 200,
    trimX: Math.max(0, Math.round((width - pixelsPerMm * mmWidth) / 2)),
    trimY: Math.max(0, Math.round((height - pixelsPerMm * mmHeight) / 2)),
  };
}

export type PhotoFit = NonNullable<ReturnType<typeof photoFit>>;
