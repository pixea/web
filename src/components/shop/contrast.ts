/** Text colour and background pairs the shop uses. Each must reach 7:1. */
export const pairs = [
  ["on-action", "action"],
  ["ink", "page"],
  ["ink", "surface"],
  ["ink", "tint"],
  ["muted", "page"],
  ["muted", "surface"],
  ["link", "page"],
  ["link", "surface"],
  ["ok", "page"],
  ["danger", "page"],
  ["danger", "danger-tint"],
  ["page", "ink"],
] as const;

/** The pairs the admin and the studio add, see workspace.css. */
export const workspacePairs = [
  ["busy", "busy-tint"],
  ["warn", "page"],
  ["warn", "warn-tint"],
  ["link", "tint"],
  ...(["task", "waste", "note", "danger-tint"] as const).flatMap(
    (ground) =>
      [
        ["ink", ground],
        ["muted", ground],
        ["link", ground],
      ] as const,
  ),
] as const;

function luminance(color: string) {
  // Builds shorten #ffffff to #fff.
  const hex = color.length === 4 ? color.replace(/[^#]/g, "$&$&") : color;
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
