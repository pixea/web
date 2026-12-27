import { createHmac } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { returnToken } from "./resume.mjs";
import support from "../content/contact.json" with { type: "json" };

const words = {
  sk: {
    private: "Jednorazový odkaz platí 48 hodín.",
    resume: "Pokračovať v objednávke",
    stop: "Vypnúť pripomienky",
    confirm: "Vypnúť pripomienky košíka?",
    detail: "Správy o objednávkach vám budeme posielať aj naďalej.",
    done: "Pripomienky sú vypnuté",
    error: "Tento odkaz už neplatí",
    help: "Ak chcete vypnúť pripomienky, napíšte nám.",
    back: "Späť na Pixea",
  },
  en: {
    private: "This one-time link works for 48 hours.",
    resume: "Continue my order",
    stop: "Stop reminders",
    confirm: "Stop cart reminders?",
    detail: "You’ll still receive updates about your orders.",
    done: "Reminders are off",
    error: "This link is no longer valid",
    help: "Contact us to stop cart reminders.",
    back: "Back to Pixea",
  },
};

function key(secret) {
  return createHmac("sha256", secret).update("pixea/cart-reminder").digest();
}

function contacts(locale) {
  const tel = support.phone.replaceAll(" ", "");
  const phone =
    locale === "sk"
      ? tel.replace(/^\+421(\d{3})(\d{3})(\d{3})$/, "0$1 $2 $3")
      : support.phone;
  return [
    [support.email, "mailto:" + support.email],
    [phone, "tel:" + tel],
  ];
}

const link =
  'style="color:#173ba8;text-decoration:underline;white-space:nowrap"';
const button =
  'style="display:inline-block;padding:14px 22px;background:#1c47c7;color:white;border:none;border-radius:12px;font:600 16px Arial,sans-serif;text-decoration:none;cursor:pointer"';

function render(locale, title, content) {
  return `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${title}</title>
  <style>
    @media(prefers-color-scheme:dark) {
      body {background:#141518!important;color:#f0f0f3!important}
      a:not(.primary),.brand {color:#9dbaff!important}
      .muted {color:#bfc3cf!important}
      .summary {background:#202532!important}
      footer {border-color:#36373b!important}
    }
  </style>
</head>
<body style="margin:0;background:#fff;color:#191a20;font:16px/25px Arial,sans-serif">
  <main style="max-width:536px;padding:36px 22px;margin:0 auto">
    <div class="brand" style="font-size:24px;font-weight:700;letter-spacing:-1px;color:#2859df;margin-bottom:28px">Pixea</div>
    <h1 style="font-size:26px;line-height:32px;letter-spacing:-.5px;margin:0 0 16px;overflow-wrap:anywhere">${title}</h1>
    ${content}
  </main>
</body>
</html>`;
}

function escape(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function recap(lines) {
  if (!lines.length) return "";
  return `<table role="presentation" width="100%" class="summary" cellspacing="0" cellpadding="0" style="border-radius:16px;background:#f2f5fc;margin:0 0 24px;padding:8px 18px;font:16px/22px Arial,sans-serif">
  ${lines
    .map(
      ({ name, units, detail }) => `<tr>
  <td style="padding:10px 0;overflow-wrap:anywhere"><strong>${escape(name)}</strong>
  ${detail ? `<div class="muted" style="font-size:15px;color:#454a55;margin-top:3px">${escape(detail)}</div>` : ""}</td>
  <td valign="top" align="right" style="padding:10px 0 10px 10px;white-space:nowrap;font-weight:bold">${units}</td>
  </tr>`,
    )
    .join("")}</table>`;
}

function offerCopy(locale, offer) {
  const sk = locale === "sk";
  const until = new Date(offer.expiresAt).toLocaleString(
    sk ? "sk-SK" : "en-GB",
    {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Bratislava",
    },
  );
  const saving = (offer.cents / 100).toLocaleString(sk ? "sk-SK" : "en-IE", {
    style: "currency",
    currency: "EUR",
  });
  return sk
    ? [
        "Dokončite objednávku teraz a získajte zľavu " +
          offer.percent +
          " % na tlač.",
        "Ušetríte " + saving + ". Platí do " + until + ".",
      ]
    : [
        "Finish your order now for " + offer.percent + "% off your prints.",
        "Save " + saving + " until " + until + " (Bratislava time).",
      ];
}

export async function reminder(
  origin,
  locale,
  secret,
  id,
  email,
  bag,
  now,
  { title, intro, lines },
  offer,
) {
  const t = words[locale];
  const path =
    locale === "sk" ? "/sk/objednavka/pokracovat" : "/en/order/resume";
  const resume =
    origin + path + "#" + (await returnToken(secret, id, email, bag, now));
  const code = await new EncryptJWT({ id, email })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .encrypt(key(secret));
  const stop =
    origin +
    "/api/unsubscribe-bag?" +
    new URLSearchParams({ lang: locale, code });
  const help = contacts(locale);
  const [promotion, deadline] = offer ? offerCopy(locale, offer) : [];
  const html = render(
    locale,
    title,
    `
    ${intro ? `<p style="margin:0 0 22px">${intro}</p>` : ""}
    ${recap(lines)}
    ${
      promotion
        ? `<p style="font-weight:bold;margin:0 0 4px">${promotion}</p>
    <p class="muted" style="font-size:15px;line-height:21px;color:#454a55;margin:0 0 18px">${deadline}</p>`
        : ""
    }
    <a class="primary" ${button} href="${resume}">${t.resume}</a>
    <p class="muted" style="font-size:14px;line-height:20px;margin:12px 0 0;color:#60646c">${t.private}</p>
    <footer style="margin-top:30px;border-top:1px solid #e1e2e5;padding-top:16px;font-size:14px;line-height:22px">
      <a ${link} href="${stop.replaceAll("&", "&amp;")}">${t.stop}</a>
      <p style="margin:12px 0 0">${help.map(([label, url]) => `<a ${link} href="${url}">${label}</a>`).join("&nbsp;&nbsp;&nbsp;")}</p>
    </footer>`,
  );
  const text = [
    title,
    intro,
    ...lines.map(({ name, units, detail }) =>
      [name, units, detail].filter(Boolean).join(" · "),
    ),
    promotion,
    deadline,
    t.resume + "\n" + resume,
    t.private,
    t.stop + "\n" + stop,
    help.map(([label]) => label).join(" · "),
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: title, html, text };
}

export async function stopReminders(request, env, params) {
  const locale = params.get("lang") === "en" ? "en" : "sk";
  const t = words[locale];
  const home = `<a ${link} href="/${locale}">${t.back}</a>`;
  function page(title, detail, action, status = 200) {
    return new Response(
      render(
        locale,
        title,
        `
      <p style="margin:0 0 22px">${detail}</p>
      ${action}`,
      ),
      {
        status,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
          "X-Robots-Tag": "noindex, nofollow",
        },
      },
    );
  }
  function invalid() {
    return page(
      t.error,
      t.help,
      `<a ${link} href="mailto:${support.email}">${support.email}</a>`,
      400,
    );
  }
  if (!["GET", "POST"].includes(request.method))
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  let user;
  try {
    const { payload } = await jwtDecrypt(
      params.get("code"),
      key(env.AUTH_SECRET),
      {
        keyManagementAlgorithms: ["dir"],
        contentEncryptionAlgorithms: ["A256GCM"],
      },
    );
    user = payload;
  } catch {
    return invalid();
  }
  const account = await env.DB.prepare(
    "SELECT reminderLocale FROM user WHERE id=? AND email=?",
  )
    .bind(user.id, user.email)
    .first();
  if (!account) return invalid();
  if (account.reminderLocale && request.method === "GET") {
    return page(
      t.confirm,
      t.detail,
      `<form method="post">
      <button ${button} type="submit" name="action" value="stop">${t.stop}</button>
    </form>`,
    );
  }
  if (account.reminderLocale) {
    if ((await request.text()) !== "action=stop") return invalid();
    await env.DB.prepare(
      "UPDATE user SET reminderLocale=NULL WHERE id=? AND email=?",
    )
      .bind(user.id, user.email)
      .run();
  }
  return page(t.done, t.detail, home);
}
