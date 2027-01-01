import {
  homepage,
  publicStylesheet,
  styleHints,
  type Suggestions,
} from "./identity";

// Use the Worker's public fetch only. No cookies, redirects or user headers.
async function readPublic(
  url: string,
  type: "text/html" | "text/css",
  signal: AbortSignal,
) {
  const response = await fetch(url, {
    headers: { Accept: type },
    credentials: "omit",
    redirect: "manual",
    signal,
  });
  const reader = response.body?.getReader();
  if (!reader) return;
  const limit = (type === "text/html" ? 256 : 128) * 1024;
  if (
    response.status !== 200 ||
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      type
  ) {
    await reader.cancel();
    return;
  }
  const bytes = new Uint8Array(limit);
  let length = 0;
  try {
    while (length < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      const slice = value.subarray(0, limit - length);
      bytes.set(slice, length);
      length += slice.length;
    }
  } finally {
    await reader.cancel();
  }

  return bytes.subarray(0, length);
}

export async function inspectHomepage(
  input: string,
): Promise<(Suggestions & { headings: string[] }) | undefined> {
  const origin = homepage(input);
  if (!origin || typeof HTMLRewriter === "undefined") return;
  const signal = AbortSignal.timeout(4500);
  const bytes = await readPublic(origin, "text/html", signal);
  if (!bytes) return;
  let stylesheet: string | undefined;
  let title = "",
    css = "";
  const headings: string[] = [];
  const meta = new Map<string, string>();
  const parsed = new HTMLRewriter()
    .on("head link[rel~=stylesheet]", {
      element(el) {
        const href = el.getAttribute("href");
        if (!stylesheet && href) stylesheet = publicStylesheet(origin, href);
      },
    })
    .on("head meta", {
      element(el) {
        const key = (
          el.getAttribute("property") ?? el.getAttribute("name")
        )?.toLowerCase();
        const value = el.getAttribute("content")?.trim();
        if (key && value && !meta.has(key)) meta.set(key, value);
      },
    })
    .on("head title", {
      text(chunk) {
        title += chunk.text;
      },
    })
    .on("style", {
      text(chunk) {
        css += chunk.text;
      },
    })
    .on("body h1, body h2", {
      element(el) {
        const style = el.getAttribute("style");
        if (style) css += el.tagName + "{" + style + "}";
        headings.push("");
      },
      text(chunk) {
        if (headings.length && headings.length <= 4) {
          const index = headings.length - 1;
          headings[index] = (headings[index] + chunk.text).slice(0, 120);
        }
      },
    })
    .on("body", {
      element(el) {
        css += "body{" + (el.getAttribute("style") ?? "") + "}";
      },
    })
    .transform(
      new Response(bytes, {
        headers: { "Content-Type": "text/html" },
      }),
    );
  await parsed.arrayBuffer();
  if (stylesheet) {
    // At most one CSS file, sharing the homepage deadline. Never load its imports.
    const extra = await readPublic(stylesheet, "text/css", signal).catch(
      () => undefined,
    );
    if (extra) css += ";" + new TextDecoder().decode(extra);
  }
  const clean = (s?: string) => s?.replace(/\s+/g, " ").trim();
  const name = clean(meta.get("og:site_name") ?? meta.get("og:title") ?? title);
  const tagline = clean(meta.get("og:description") ?? meta.get("description"));
  return {
    headings: headings
      .slice(0, 4)
      .map((s) => clean(s) || "")
      .filter(Boolean),
    name: name && name.length <= 60 ? name : undefined,
    tagline: tagline && tagline.length <= 100 ? tagline : undefined,
    ...styleHints(css, meta.get("theme-color")),
  };
}
