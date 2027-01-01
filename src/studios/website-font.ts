import { isOpenFont, type Typography } from "./fonts.ts";

// Only return a known font ID. Website CSS is never rendered or sent to the model.
function matchFamily(stack: string): Typography | undefined {
  for (const raw of stack.split(",")) {
    const key = raw
      .toLowerCase()
      .replace(/!important/g, "")
      .trim()
      .replace(/["']/g, "")
      .replace(/[ _]+/g, "-")
      .replace(/-variable$/, "");
    if (isOpenFont(key)) return key;
    if (["georgia", "times-new-roman", "serif"].includes(key)) return "classic";
    if (["helvetica", "arial", "system-ui"].includes(key)) return "minimal";
    if (["sans-serif", "raleway"].includes(key)) return "modern";
    if (key === "cursive") return "dancing-script";
  }
}

// Prefer headings to body copy. Resolve common CSS custom properties with
// a fixed depth limit, without evaluating imports, arbitrary CSS or URLs.
export function websiteFont(css: string) {
  const variables = new Map<string, string>();
  const candidates: string[][] = [[], [], [], []];
  const clean = css.replace(/\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//g, "");
  for (const rule of clean.split("}")) {
    const at = rule.lastIndexOf("{");
    const selector = rule.slice(0, at).split(";").pop() ?? "";
    if (/@font-face/i.test(selector)) continue;
    const rank = /\b(h[1-6]|heading|headline|title)\b/i.test(selector)
      ? 0
      : /\b(body|html|root)\b/i.test(selector)
        ? 2
        : 3;
    for (const declaration of rule.slice(at + 1).split(";")) {
      const match = declaration
        .trim()
        .match(/^(font-family|--[\w-]{1,80})\s*:\s*([\s\S]{1,180})$/i);
      if (!match) continue;
      const [, prop, value] = match;
      if (prop.startsWith("--")) {
        variables.set(prop, value);
        if (/(heading|title|headline|h1)/i.test(prop))
          candidates[1].push(value);
      } else candidates[rank].push(value);
    }
  }
  for (const group of candidates) {
    for (let i = group.length - 1; i >= 0; i--) {
      let value = group[i];
      for (let depth = 0; depth < 4; depth++) {
        const ref = value.match(/^var\(\s*(--[\w-]+)/i);
        if (!ref) break;
        value =
          variables.get(ref[1]) ?? value.slice(ref[0].length).replace(")", "");
      }
      const key = matchFamily(value);
      if (key) return key;
    }
  }
}
