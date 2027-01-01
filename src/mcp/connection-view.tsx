import { headers } from "./oauth";
export const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const labels: Record<string, string> = {
  deliveryFee: "Delivery",
  paymentFee: "Payment fee",
  cents: "Price",
  agreedTerms: "Terms",
  itemId: "Item",
  orderId: "Order",
};
export function show(value: unknown, key = "", depth = 0): string {
  if (depth > 12) return "<pre>" + escape(JSON.stringify(value)) + "</pre>";
  if (value == null) return "—";
  if (
    typeof value === "number" &&
    [
      "subtotal",
      "total",
      "deliveryFee",
      "paymentFee",
      "cents",
      "grossCents",
    ].includes(key)
  )
    return (value / 100).toFixed(2) + " €";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value !== "object") return escape(String(value));
  if (Array.isArray(value))
    return value.length
      ? value
          .map((v) => "<section>" + show(v, key, depth + 1) + "</section>")
          .join("")
      : "—";
  return (
    "<dl>" +
    Object.entries(value)
      .map(
        ([name, v]) =>
          "<dt>" +
          escape(
            Object.hasOwn(labels, name)
              ? labels[name]
              : name.replace(/([a-z])([A-Z])/g, "$1 $2"),
          ) +
          "</dt><dd>" +
          show(v, name, depth + 1) +
          "</dd>",
      )
      .join("") +
    "</dl>"
  );
}
export function page(title: string, html: string, status = 200) {
  const live = process.env.PIXEA_ENVIRONMENT === "production";
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pixea · ' +
      (live ? "Live shop" : "Dev") +
      "</title><style>body{font:16px/1.5 system-ui;color:#222;max-width:680px;margin:6vh auto;padding:20px;overflow-wrap:anywhere}dt{color:#686868;font-size:13px;text-transform:capitalize}dd{margin:0 0 10px;white-space:pre-wrap}section{border-top:1px solid #ccc;padding:6px 0}dl dl{border-left:2px solid #ccc;padding-left:14px}img{max-width:100%}pre{white-space:pre-wrap;background:#f6f6f6;padding:14px;border-radius:12px}button{border:none;background:#242424;color:white;padding:12px 22px;border-radius:24px;margin:8px 8px 8px 0;font:inherit;cursor:pointer}button+button{background:#eee;color:#222}a{color:inherit}small{color:#636363}</style><small>" +
      (live ? "PIXEA · LIVE SHOP" : "PIXEA · DEV · TEST DATA") +
      "</small><h1>" +
      escape(title) +
      "</h1>" +
      html +
      '<p><a href="/api/connections">Manage connections</a></p></html>',
    {
      status,
      headers: {
        ...headers,
        // Keep the Origin on same-site form POSTs. Never include a review ID,
        // invitation or OAuth query string in the referrer.
        "Referrer-Policy": "strict-origin",
        "content-type": "text/html; charset=utf-8",
        "content-security-policy":
          "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        "x-frame-options": "DENY",
      },
    },
  );
}
// Finish the same-origin POST before navigating. Chromium can apply the
// form's CSP to later redirects made by the OAuth client itself.
export function returnToClient(callback: URL) {
  const href = escape(callback.href);
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Returning to your app · Pixea</title>
<meta http-equiv="refresh" content="0;url=${href}"></head>
<body><p>Returning to your app…</p>
<a href="${href}" rel="noreferrer">Continue to ${escape(callback.hostname)}</a></body></html>`,
    {
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        "X-Frame-Options": "DENY",
      },
    },
  );
}

export const buttons = (label: string, fields = "", multipart = false) =>
  (multipart
    ? '<form method="post" enctype="multipart/form-data">'
    : '<form method="post">') +
  fields +
  '<button name="decision" value="approve">' +
  label +
  '</button><button name="decision" value="deny">Decline</button></form>';
