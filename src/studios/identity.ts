import { contrast } from "../components/shop/contrast.ts";
import type { CSSProperties } from "react";

export const fonts = ["modern", "classic", "minimal"] as const;
export type Typography = (typeof fonts)[number];
export type Identity = {
  accent: string | null;
  background: string | null;
  typography: Typography | null;
  tagline: string | null;
  website: string | null;
};
export type Suggestions = {
  name?: string;
  tagline?: string;
  colours: string[];
  typography?: Typography;
};

export const colour = /^#[a-f0-9]{6}$/i;

// A studio can link to its public homepage. Never interpret credentials,
// query strings, paths or non-standard ports as part of a brand.
export function homepage(input: string) {
  const value = input.trim();
  if (!value || value.length > 255 || /[\\@?#\s]/.test(value)) return;
  try {
    const url = new URL(value.includes("://") ? value : "https://" + value);
    const host = url.hostname;
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      host.length > 253 ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|lan|home|arpa|onion|example|pixea\.sk)$/.test(
        host,
      )
    )
      return;
    return url.origin;
  } catch {
    return;
  }
}

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (values: number[]) =>
  "#" + values.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
function mix(a: string, b: string, weight: number) {
  const other = rgb(b);
  return hex(rgb(a).map((v, i) => v + (other[i] - v) * weight));
}
const white = "#ffffff",
  black = "#000000";
function readable(
  value: string,
  against: string,
  towards: string,
  minimum: number,
) {
  for (let i = 0; i <= 20; i++) {
    const candidate = mix(value, towards, i / 20);
    if (contrast(candidate, against) >= minimum) return candidate;
  }
  return towards;
}

export function theme(
  identity: Pick<Identity, "accent" | "background" | "typography">,
) {
  const accent =
    identity.accent && colour.test(identity.accent)
      ? identity.accent
      : "#224db9";
  const tint =
    identity.background && colour.test(identity.background)
      ? identity.background
      : accent;
  const action = readable(accent, white, black, 7);
  const paper = readable(tint, black, white, 16);
  const heading =
    identity.typography === "classic"
      ? 'Georgia, "Times New Roman", serif'
      : identity.typography === "minimal"
        ? "var(--font-body)"
        : "var(--font-heading)";
  return {
    "--studio-accent": accent,
    "--studio-paper": paper,
    "--studio-dark": mix(tint, black, 0.86),
    "--studio-action": action,
    "--studio-hover": mix(action, black, 0.16),
    "--studio-link": readable(action, paper, black, 7),
    "--studio-bright": readable(accent, "#303030", white, 7),
    "--studio-heading": heading,
    "--studio-weight":
      identity.typography === "classic"
        ? 400
        : identity.typography === "minimal"
          ? 500
          : 750,
  } as CSSProperties;
}

// Bin near-identical antialiased pixels, ignore transparent padding and
// separate representative colours so a white canvas doesn't dominate.
export function logoColours(pixels: Uint8ClampedArray) {
  const bins = new Map<number, number[]>();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 160) continue;
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2];
    const key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    bin[0] += r;
    bin[1] += g;
    bin[2] += b;
    bin[3]++;
    bins.set(key, bin);
  }
  const picked: string[] = [];
  for (const bin of [...bins.values()].sort((a, b) => b[3] - a[3])) {
    const c = hex(bin.slice(0, 3).map((v) => v / bin[3]));
    if (
      picked.every(
        (other) => Math.hypot(...rgb(other).map((v, i) => v - rgb(c)[i])) > 55,
      )
    )
      picked.push(c);
    if (picked.length === 5) break;
  }
  return picked.sort(
    (a, b) => Number(contrast(a, black) > 18) - Number(contrast(b, black) > 18),
  );
}

export function styleHints(css: string, themeColor?: string) {
  const colours = new Set<string>();
  for (const match of [
    themeColor,
    ...css.matchAll(
      /(?:--[\w-]*(?:brand|accent|primary|background)|background(?:-color)?|color)\s*:\s*(#[a-f\d]{6}|#[a-f\d]{3})\b/gi,
    ),
  ].slice(0, 100)) {
    const raw = typeof match === "string" ? match.trim() : match?.[1];
    if (!raw) continue;
    const c = raw.length === 4 ? raw.replace(/[a-f\d]/gi, "$&$&") : raw;
    if (colour.test(c)) colours.add(c.toLowerCase());
    if (colours.size === 5) break;
  }
  const family = css.match(/font-family\s*:\s*([^;}]{1,140})/i)?.[1];
  const typography: Typography | undefined = !family
    ? undefined
    : /georgia|times new roman|playfair|garamond|baskerville|(?:^|[ ,])serif\b/i.test(
          family,
        )
      ? "classic"
      : /inter\b|helvetica|arial|system-ui/i.test(family)
        ? "minimal"
        : /sans-serif|raleway|montserrat/i.test(family)
          ? "modern"
          : undefined;
  return { colours: [...colours], typography };
}
