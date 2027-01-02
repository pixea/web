import { fonts, logos, shape, themes } from "@pixea/brand";
import { idleDays, reviewDays, servers } from "./identity";
import { activeUntil, reviewAt } from "./lifetime";
import { headers, type Audience, type Grant } from "./oauth";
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
  mcpBeta: "MCP private beta",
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
// OAuth, upload and approval forms stay script-free. Use Pixea's own
// wordmark and design tokens without loading any external resources.
const variables = (theme: typeof themes.light) =>
  Object.entries({ ...theme, ...shape })
    .map(([key, value]) => `--${key}:${value}`)
    .join(";");
const styles = `
:root{${variables(themes.light)};color-scheme:light dark}
.dark{display:none}
@media(prefers-color-scheme:dark){:root{${variables(themes.dark)}}.light{display:none}.dark{display:block}}
*{box-sizing:border-box}
body{margin:0;background:var(--surface);color:var(--ink);font:1rem/1.5 ${fonts.body};overflow-wrap:anywhere}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:22px 0}
header svg{width:102px;height:auto;vertical-align:middle}
header span{font-size:.77rem;letter-spacing:.06em;font-weight:700;color:var(--link)}
.wrap{max-width:640px;margin:auto;padding:0 16px}
main{background:var(--page);border:1px solid var(--line);border-radius:var(--radius-panel);padding:clamp(18px,5vw,36px)}
h1{font:750 clamp(1.65rem,5vw,2.1rem)/1.12 ${fonts.heading};letter-spacing:-.035em;margin:0 0 20px}
h2{font-size:1.05rem;margin:20px 0 8px}
ul{padding-left:1.3rem;margin:0}li{margin:6px 0}li::marker{color:var(--action)}
dt,small,footer,details{color:var(--muted);font-size:.925rem}dt:first-letter{text-transform:uppercase}
dd{margin:0 0 10px;white-space:pre-wrap;font-weight:550}
dl dl{border-left:2px solid var(--line);padding-left:14px}
.facts{background:var(--tint);display:grid;grid-template-columns:1fr 1fr;gap:12px;border-radius:var(--radius-field);padding:16px}
.facts div:first-child{grid-column:1/-1}.facts dd{margin:0}
section{border-top:1px solid var(--line);padding:12px 0}
img{max-width:100%}pre{white-space:pre-wrap;background:var(--surface);padding:14px;border-radius:var(--radius-field)}
a,summary{color:var(--link);font-weight:600;cursor:pointer}
code{display:block;margin:6px 0}
form{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}
form p,form input{width:100%;margin:0;min-width:0}
input{padding:10px;border:1px solid var(--edge);border-radius:var(--radius-field);font:inherit}
button{border:none;background:var(--action);color:var(--on-action);min-height:var(--control-touch);padding:10px 20px;border-radius:var(--radius-button);font:inherit;font-weight:600;cursor:pointer}
button:hover{background:var(--action-hover)}
button+button{background:var(--page);color:var(--ink);box-shadow:inset 0 0 0 1px var(--edge)}
button+button:hover{background:var(--surface)}
:focus-visible{outline:3px solid var(--action);outline-offset:3px}
footer{padding:18px 0 28px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
@media(max-width:480px){button{width:100%}header svg{width:86px}}
@media(max-width:370px){.facts{grid-template-columns:1fr}}
`;
const brand = `<span class="light">${logos.logo}</span><span class="dark">${logos["logo-dark"]}</span>`;
export function page(title: string, html: string, status = 200, sk = false) {
  const live = process.env.PIXEA_ENVIRONMENT === "production";
  const locale = sk ? "sk" : "en";
  const env = live
    ? sk
      ? "ŽIVÝ OBCHOD"
      : "LIVE SHOP"
    : sk
      ? "DEV · TESTOVACIE DÁTA"
      : "DEV · TEST DATA";
  return new Response(
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escape(title)} · Pixea</title><style>${styles}</style></head>
    <body><div class="wrap"><header><a href="/${locale}" aria-label="Pixea">${brand}</a><span>${env}</span></header>
    <main><h1>${escape(title)}</h1>${html}</main>
    <footer><a href="/${locale}/auth?tab=mcp">${sk ? "Môj účet" : "My account"}</a>
    <a href="/api/connections">${sk ? "Spravovať prepojenia" : "Manage connections"}</a></footer>
    </div></body></html>`,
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
export function returnToClient(callback: URL, sk = false) {
  const href = escape(callback.href);
  return new Response(
    `<!doctype html><html lang="${sk ? "sk" : "en"}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${sk ? "Návrat do aplikácie" : "Returning to your app"} · Pixea</title>
<meta http-equiv="refresh" content="0;url=${href}"></head>
<body><header>${logos.logo.replace('width="780" height="301"', 'width="102" height="40"')}</header>
<p>${sk ? "Vraciate sa do aplikácie…" : "Returning to your app…"}</p>
<a href="${href}" rel="noreferrer">${sk ? "Pokračovať na" : "Continue to"} ${escape(callback.hostname)}</a></body></html>`,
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

export const buttons = (
  label: string,
  fields = "",
  multipart = false,
  sk = false,
) =>
  (multipart
    ? '<form method="post" enctype="multipart/form-data">'
    : '<form method="post">') +
  fields +
  '<button name="decision" value="approve">' +
  label +
  '</button><button name="decision" value="deny">' +
  (sk ? "Odmietnuť" : "Decline") +
  "</button></form>";

function appName(callback: string) {
  // Derive the label from the validated redirect, never the supplied client name.
  const host = new URL(callback).hostname;
  if (host === "chatgpt.com") return "ChatGPT";
  if (host.endsWith(".googleusercontent.com")) return "Gemini (Google)";
  return escape(host);
}

const scopes = {
  en: {
    customer: [
      "Read your account, orders and shared galleries.",
      "Upload photos, edit your cart, share drafts and favourites, and prepare checkout.",
    ],
    studio: [
      "View and manage your studio, galleries and original photos.",
      "Change sharing and access to galleries.",
    ],
    admin: [
      "Read customer data, messages and original print details.",
      "Manage orders, payments, users, products and shop settings.",
    ],
  },
  sk: {
    customer: [
      "Čítať údaje účtu, objednávky a zdieľané galérie.",
      "Nahrávať fotky, upravovať košík, zdieľať návrhy a výbery a pripraviť objednávku.",
    ],
    studio: [
      "Zobraziť a spravovať štúdio, galérie a originály fotiek.",
      "Meniť zdieľanie a prístup ku galériám.",
    ],
    admin: [
      "Čítať údaje zákazníkov, správy a podrobnosti o tlači vrátane originálov.",
      "Spravovať objednávky, platby, používateľov, produkty a nastavenia obchodu.",
    ],
  },
};

export function consentPage(
  server: Audience,
  email: string | null | undefined,
  callback: string,
  sk: boolean,
) {
  const unit = sk ? " dní" : " days";
  const account = email
    ? escape(email)
    : sk
      ? "Košík hosťa v tomto prehliadači"
      : "Guest cart in this browser";
  return page(
    (sk ? "Prepojiť " : "Connect ") + servers[server].title + "?",
    `<dl class="facts">
      <div><dt>${sk ? "Účet Pixea" : "Pixea account"}</dt><dd>${account}</dd></div>
      <div><dt>${sk ? "Aplikácia" : "App"}</dt><dd>${appName(callback)}</dd></div>
      <div><dt>${sk ? "Platnosť bez obnovy" : "Valid without renewal for"}</dt><dd>${idleDays[server] + unit}</dd></div>
      <div><dt>${sk ? "Nový súhlas po" : "Reconnect after"}</dt><dd>${reviewDays[server] + unit}</dd></div>
    </dl>
    <p>${sk ? "Aplikácia môže prístup obnovovať automaticky aj na pozadí. Obnovou sa predĺži platnosť, dátum nového súhlasu sa však nemení. Prístup môžete kedykoľvek zrušiť." : "The app can renew access automatically in the background. Each renewal restarts the idle period. The date you need to reconnect stays the same. You can revoke access at any time."}</p>
    <h2>${sk ? "Čo bude môcť aplikácia robiť" : "What the app can do"}</h2>
    <ul>${scopes[sk ? "sk" : "en"][server].map((s) => "<li>" + s + "</li>").join("")}</ul>
    <p>${sk ? "Prístup povoľte iba vtedy, ak ste prepojenie začali vy. Citlivé zmeny potvrdíte samostatne v Pixea." : "Only allow access if you started this connection. You’ll review sensitive changes separately in Pixea."}</p>
    <details><summary>${sk ? "Návratová adresa" : "Return address"} · ${escape(new URL(callback).hostname)}</summary><code>${escape(callback)}</code></details>
    ${buttons(sk ? "Povoliť prepojenie" : "Allow connection", "", false, sk)}`,
    200,
    sk,
  );
}

function deadlineText(grant: Grant, sk: boolean) {
  const date = (time: number) =>
    new Date(time).toLocaleString(sk ? "sk-SK" : "en-GB", {
      timeZone: "Europe/Bratislava",
      timeZoneName: "short",
    });
  const review = reviewAt(grant);
  if (review === undefined)
    return `<p>${sk ? "Platí do" : "Expires"} ${date(grant.expires)}</p>`;
  const idle =
    activeUntil(grant) < review
      ? `<p>${sk ? "Bez ďalšej obnovy vyprší" : "Expires unless renewed by"} ${date(grant.expires)}</p>`
      : "";
  const reminder =
    review - Date.now() <= 7 * 86400000
      ? `<p><strong>${sk ? "Aby ste neprišli o prístup, obnovte prepojenie v nastaveniach aplikácie už teraz a potvrďte ho v Pixea." : "To avoid an interruption, reconnect now in your app’s settings and approve access in Pixea."}</strong></p>`
      : "";
  return `${idle}<p>${sk ? "Nový súhlas bude potrebný" : "Reconnect by"} ${date(review)}</p>${reminder}`;
}

export function connectionsPage(account: string, grants: Grant[], sk: boolean) {
  return page(
    sk ? "Prepojené aplikácie" : "Connected apps",
    account +
      (grants
        .map(
          (
            g,
          ) => `<section><strong>${servers[g.server].title} · ${appName(g.callback)}</strong>
      ${deadlineText(g, sk)}
      <details><summary>${sk ? "Návratová adresa" : "Return address"}</summary><code>${escape(g.callback)}</code></details>
      <form method="post" action="?remove=${escape(g.id)}"><button name="decision" value="approve">${sk ? "Zrušiť prepojenie" : "Revoke"}</button></form></section>`,
        )
        .join("") ||
        (sk
          ? "<p>Nemáte aktívne prepojenia.</p>"
          : "<p>No active connections.</p>")),
    200,
    sk,
  );
}
