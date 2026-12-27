import type { Destination } from "./model";

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/(\d{3}) (\d{2})\b/g, "$1$2");
}

export function indexPoints(points: Destination[]) {
  return points.map(({ id, label }) => ({
    id,
    label,
    search: normalize(label),
  }));
}

export function matchPoints(
  index: ReturnType<typeof indexPoints>,
  query: string,
) {
  const words = normalize(query).trim().split(/\s+/);
  return index.filter((point) =>
    words.every((word) => point.search.includes(word)),
  );
}
