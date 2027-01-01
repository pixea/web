import { homepage, styleHints, type Suggestions } from "./identity";

// Only use Cloudflare Workers' public fetch. Do not follow redirects, load
// linked assets, run scripts or forward any client headers to the site.
export async function inspectHomepage(
  input: string,
): Promise<Suggestions | undefined> {
  const origin = homepage(input);
  if (!origin || typeof HTMLRewriter === "undefined") return;
  const response = await fetch(origin, {
    headers: { Accept: "text/html" },
    credentials: "omit",
    redirect: "manual",
    signal: AbortSignal.timeout(4500),
  });
  const reader = response.body?.getReader();
  if (!reader) return;
  const limit = 256 * 1024;
  if (
    response.status !== 200 ||
    !/^text\/html(?:;|$)/i.test(response.headers.get("content-type") ?? "")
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

  let title = "",
    css = "";
  const meta = new Map<string, string>();
  const parsed = new HTMLRewriter()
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
    .on("body", {
      element(el) {
        css += ";" + (el.getAttribute("style") ?? "");
      },
    })
    .transform(
      new Response(bytes.subarray(0, length), {
        headers: { "Content-Type": "text/html" },
      }),
    );
  await parsed.arrayBuffer();
  const clean = (s?: string) => s?.replace(/\s+/g, " ").trim();
  const name = clean(meta.get("og:site_name") ?? meta.get("og:title") ?? title);
  const tagline = clean(meta.get("og:description") ?? meta.get("description"));
  return {
    name: name && name.length <= 60 ? name : undefined,
    tagline: tagline && tagline.length <= 100 ? tagline : undefined,
    ...styleHints(css, meta.get("theme-color")),
  };
}
