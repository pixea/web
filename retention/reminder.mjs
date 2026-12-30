import {
  advert,
  imprint,
  button,
  contactLine,
  letter,
  link,
  muted,
  rows,
  submit,
  text as paragraph,
} from "../src/emails/template.ts";
import { createHmac } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { deadline, money } from "../src/shop/copy.ts";
import { withdraw } from "../src/shop/consent.ts";
import { returnToken } from "./resume.mjs";
import { contactLinks, loadShop } from "../src/lib/shop-details.ts";

const words = {
  sk: {
    private: "Jednorazový odkaz platí 48 hodín.",
    resume: "Pokračovať v objednávke",
    stop: "Vypnúť pripomienky",
    confirm: "Vypnúť pripomienky a ponuky?",
    detail: "Správy o objednávkach vám budeme posielať aj naďalej.",
    done: "Pripomienky a ponuky sú vypnuté",
    error: "Tento odkaz už neplatí",
    help: "Ak chcete vypnúť pripomienky, napíšte nám.",
    back: "Späť na Pixea",
  },
  en: {
    private: "This one-time link works for 48 hours.",
    resume: "Continue my order",
    stop: "Stop reminders",
    confirm: "Stop reminders and offers?",
    detail: "You’ll still receive updates about your orders.",
    done: "Reminders and offers are off",
    error: "This link is no longer valid",
    help: "Contact us to stop cart reminders.",
    back: "Back to Pixea",
  },
};

function key(secret) {
  return createHmac("sha256", secret).update("pixea/cart-reminder").digest();
}

function offerCopy(locale, offer) {
  const sk = locale === "sk";
  const until = deadline(offer.expiresAt, locale);
  const saving = money(offer.cents, locale);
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

/** Switches off everything we send beyond the customer's own orders. */
export async function stopLink(origin, locale, secret, id, email) {
  const code = await new EncryptJWT({ id, email })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .encrypt(key(secret));
  return (
    origin +
    "/api/unsubscribe-bag?" +
    new URLSearchParams({ lang: locale, code })
  );
}

export async function reminder(
  shop,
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
  const stop = await stopLink(origin, locale, secret, id, email);
  const help = contactLinks(shop, locale);
  const [promotion, deadline] = offer ? offerCopy(locale, offer) : [];
  const html = letter({
    locale,
    shop,
    title,
    preview: intro || title,
    content:
      (intro ? paragraph(intro) : "") +
      rows(
        lines.map(({ name, detail, units }) => ({
          name,
          detail,
          value: units,
        })),
      ) +
      (promotion ? rows([{ name: promotion, detail: deadline }]) : "") +
      button(t.resume, resume) +
      muted(t.private),
    footer: advert[locale],
    links: [{ label: t.stop, href: stop }, ...help],
  });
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
    advert[locale],
    contactLine(help),
    imprint(locale, shop).join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: title, html, text };
}

/** The law asks us to confirm in writing that someone's consent has ended. */
export function stopped(locale, shop) {
  const t = words[locale];
  const help = contactLinks(shop, locale);
  return {
    subject: "Pixea · " + t.done,
    text: [
      t.done,
      t.detail,
      contactLine(help),
      imprint(locale, shop).join("\n"),
    ].join("\n\n"),
    html: letter({
      locale,
      shop,
      title: t.done,
      preview: t.detail,
      content: paragraph(t.detail),
      links: help,
    }),
  };
}

export async function stopReminders(request, env, params) {
  const locale = params.get("lang") === "en" ? "en" : "sk";
  const t = words[locale];
  const shop = await loadShop(env.DB);
  const home = link(t.back, "/" + locale);
  function page(title, detail, action, status = 200) {
    return new Response(
      letter({
        locale,
        shop,
        title,
        content: paragraph(detail) + action,
        page: true,
      }),
      {
        status,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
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
      link(shop.email, "mailto:" + shop.email),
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
    return page(t.confirm, t.detail, submit(t.stop, "action", "stop"));
  }
  if (account.reminderLocale) {
    if ((await request.text()) !== "action=stop") return invalid();
    await withdraw(env.DB, user.id);
  }
  return page(t.done, t.detail, home);
}
