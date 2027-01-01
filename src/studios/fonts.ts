// Studio headings only. Each family ships in one weight with Latin and
// Latin Extended coverage. Keep the IDs stable in D1 and MCP.
export const faces = {
  "playfair-display": {
    name: "Playfair Display",
    group: "serif",
    tone: "high contrast, editorial",
  },
  lora: { name: "Lora", group: "serif", tone: "soft, calligraphic" },
  "cormorant-garamond": {
    name: "Cormorant Garamond",
    group: "serif",
    tone: "delicate, romantic",
  },
  "libre-baskerville": {
    name: "Libre Baskerville",
    group: "serif",
    tone: "traditional, dignified",
  },
  fraunces: { name: "Fraunces", group: "serif", tone: "expressive, retro" },
  bitter: { name: "Bitter", group: "serif", tone: "sturdy slab serif" },
  montserrat: { name: "Montserrat", group: "sans", tone: "bold, geometric" },
  "dm-sans": { name: "DM Sans", group: "sans", tone: "quiet, clean" },
  manrope: { name: "Manrope", group: "sans", tone: "modern, airy" },
  inter: { name: "Inter", group: "sans", tone: "neutral, precise" },
  nunito: { name: "Nunito", group: "sans", tone: "rounded, friendly" },
  "space-grotesk": {
    name: "Space Grotesk",
    group: "sans",
    tone: "angular, contemporary",
  },
  cinzel: {
    name: "Cinzel",
    group: "display",
    tone: "formal, inscriptional capitals",
  },
  oswald: { name: "Oswald", group: "display", tone: "condensed, graphic" },
  "abril-fatface": {
    name: "Abril Fatface",
    group: "display",
    tone: "heavy, dramatic curves",
  },
  "dancing-script": {
    name: "Dancing Script",
    group: "script",
    tone: "flowing signature",
  },
  caveat: { name: "Caveat", group: "script", tone: "relaxed handwriting" },
  pacifico: {
    name: "Pacifico",
    group: "script",
    tone: "playful brush lettering",
  },
} as const;
export type OpenFont = keyof typeof faces;
export const openFonts = Object.keys(faces) as [OpenFont, ...OpenFont[]];
export const fonts = [...openFonts, "modern", "classic", "minimal"] as const;
export type Typography = (typeof fonts)[number];

export function isOpenFont(key?: string | null): key is OpenFont {
  return !!key && Object.hasOwn(faces, key);
}

export function headingFont(key: Typography | null) {
  if (!isOpenFont(key)) {
    if (key === "classic")
      return { family: 'Georgia, "Times New Roman", serif', weight: 400 };
    if (key === "minimal") return { family: "var(--font-body)", weight: 500 };
    return { family: "var(--font-heading)", weight: 750 };
  }
  const { name, group } = faces[key];
  const fallback =
    group === "serif" || key === "cinzel" || key === "abril-fatface"
      ? "Georgia, serif"
      : "var(--font-body)";
  return {
    family: '"' + name + '", ' + fallback,
    weight: key === "abril-fatface" || key === "pacifico" ? 400 : 600,
    spacing: group === "script" || group === "display" ? "normal" : "-0.015em",
  };
}
