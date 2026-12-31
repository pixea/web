import type { Interpretation } from "./plan";

/** Undefined when the request couldn't be read at all. */
export async function ask(
  body: {
    cart: string;
    item?: string;
    ids: string[];
    text: string;
    locale: string;
    replace?: boolean;
  },
  signal: AbortSignal,
): Promise<Interpretation | "changed" | undefined> {
  try {
    const response = await fetch("/api/order-intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (response.status === 409) return "changed";
    if (response.ok) return await response.json();
  } catch {}
}
