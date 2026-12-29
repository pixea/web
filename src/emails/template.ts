import { colors, themes } from "@pixea/brand";
import support from "../../content/contact.json" with { type: "json" };
import { seller, shopAddress } from "../lib/seller.ts";
import { logos } from "./logo.ts";

/** The one design every Pixea email uses. Colours and logos come from
 *  @pixea/brand, and everything below escapes the text it is given. */

type Locale = "en" | "sk";
type Link = { label: string; href: string };
export type Row = {
  name: string;
  detail?: string;
  value?: string;
  strong?: boolean;
};

const { light, dark } = themes;
const font =
  "font-family:system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
const wrap = "overflow-wrap:anywhere;word-break:break-word";
const table =
  'table role="presentation" cellpadding="0" cellspacing="0" border="0"';

export function escape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function contacts(locale: Locale): Link[] {
  const digits = support.phone.replaceAll(" ", "");
  return [
    { label: support.email, href: "mailto:" + support.email },
    {
      label:
        locale === "sk"
          ? digits.replace(/^\+421(\d{3})(\d{3})(\d{3})$/, "0$1 $2 $3")
          : support.phone,
      href: "tel:" + digits,
    },
  ];
}

/** Who sent the email. Slovak law asks for the company's name and form, seat,
 *  number and register entry in every business email (§ 3a, Act 513/1991). */
export function imprint(locale: Locale) {
  const sk = locale === "sk";
  const { name, street, zip, city, companyId, register } = seller;
  return [
    `${name}, ${street}, ${zip} ${city}`,
    `IČO ${companyId} · ${register}`,
    (sk ? "Predajňa: " : "Shop: ") + shopAddress,
  ];
}

/** Marks an email that offers a discount. The Czech words are required for
 *  customers in Czechia (§ 7, Act 480/2004). */
export const advert = {
  sk: "Obchodné oznámenie (obchodní sdělení)",
  en: "Commercial message (obchodní sdělení)",
};

export const text = (value: string) =>
  `<p style="margin:0 0 16px;font-size:16px;line-height:25px;${wrap}">${escape(value)}</p>`;

export const muted = (value: string) =>
  `<p class="muted" style="margin:0 0 16px;font-size:15px;line-height:22px;color:${light.muted};${wrap}">${escape(value)}</p>`;

/** Words a person wrote, kept apart from ours. */
export const quote = (value: string) =>
  `<p style="margin:0 0 20px;padding:2px 0 2px 16px;border-left:3px solid ${colors.blue};font-size:16px;line-height:25px;${wrap}">${escape(value).replace(/\r?\n/g, "<br>")}</p>`;

export const code = (value: string) =>
  `<p class="tint" style="margin:0 0 20px;padding:20px 4px;border-radius:12px;background:${light.tint};text-align:center;font:700 28px/34px 'Courier New',monospace;letter-spacing:3px;white-space:nowrap;-webkit-user-select:all;user-select:all">${escape(value)}</p>`;

/** What was ordered, with prices on the right. */
export const rows = (lines: Row[]) =>
  lines.length
    ? `<${table} width="100%" class="panel" style="margin:0 0 24px;border-radius:16px;background:${light.surface};border-collapse:separate">
${lines
  .map(({ name, detail, value, strong }, i) => {
    const line = i ? `border-top:1px solid ${light.line};` : "";
    const size = `font-size:16px;line-height:23px;${strong ? "font-weight:700;" : ""}`;
    return `<tr>
<td class="line" style="${line}padding:12px 8px 12px 18px;${size}${wrap}">${strong ? escape(name) : `<strong>${escape(name)}</strong>`}${detail ? `<br><span class="muted" style="font-size:15px;color:${light.muted}">${escape(detail)}</span>` : ""}</td>
<td class="line" align="right" valign="top" style="${line}padding:12px 18px 12px 8px;${size}white-space:nowrap">${escape(value ?? "")}</td>
</tr>`;
  })
  .join("\n")}
</table>`
    : "";

/** Where an order is, drawn like the coloured line of our logo. */
export function steps(labels: string[], current: number) {
  const inks = [colors.blue, colors.pink, colors.yellow, light.ink];
  const cells = labels.map((label, i) => {
    const reached = i <= current;
    const bar = `<div class="${reached ? (i === 3 ? "ink" : "") : "rest"}" style="height:5px;line-height:5px;font-size:0;border-radius:3px;background:${reached ? inks[i] : light.line}">&nbsp;</div>`;
    const style = i === current ? "font-weight:700" : `color:${light.muted}`;
    return `<td width="25%" valign="top" style="padding:0 ${6 - i * 2}px 0 ${i * 2}px">${bar}<div class="${i === current ? "" : "muted"}" style="padding-top:8px;font-size:14px;line-height:19px;${style}">${escape(label)}</div></td>`;
  });
  return `<${table} width="100%" style="margin:4px 0 24px;table-layout:fixed"><tr>${cells.join("")}</tr></table>`;
}

const buttonStyle = `display:inline-block;padding:13px 24px;border:0;border-radius:14px;background:${light.action};color:${light["on-action"]};${font};font-size:16px;line-height:22px;font-weight:600;text-decoration:none`;

export const button = (label: string, href: string) =>
  `<${table} style="margin:0 0 20px"><tr><td bgcolor="${light.action}" class="action" style="border-radius:14px;mso-padding-alt:13px 24px"><a class="primary" href="${escape(href)}" style="${buttonStyle}">${escape(label)}</a></td></tr></table>`;

/** Only for the web pages an email opens. Email apps drop forms. */
export const submit = (label: string, name: string, value: string) =>
  `<form method="post"><button class="primary" type="submit" name="${name}" value="${value}" style="${buttonStyle};cursor:pointer">${escape(label)}</button></form>`;

const anchor = ({ label, href }: Link) =>
  `<a class="link" href="${escape(href)}" style="color:${light.link};text-decoration:underline;white-space:nowrap">${escape(label)}</a>`;

const reach = ({ label, href }: Link) =>
  (href.startsWith("mailto:")
    ? "e: "
    : href.startsWith("tel:")
      ? "tel.: "
      : "") + anchor({ label, href });

/** Plain-text form of the same contact links, with e: and tel.: in front. */
export function contactLine(links: Link[]) {
  return links
    .map(({ label, href }) =>
      href.startsWith("mailto:")
        ? "e: " + label
        : href.startsWith("tel:")
          ? "tel.: " + label
          : label,
    )
    .join(" · ");
}

export const link = (label: string, href: string) =>
  `<p style="margin:0 0 16px;font-size:16px;line-height:25px">${anchor({ label, href })}</p>`;

export function letter({
  locale,
  title,
  preview = title,
  content,
  footer,
  links = [],
  aside,
  page,
}: {
  locale: Locale;
  title: string;
  /** The line shown next to the subject in the inbox. */
  preview?: string;
  /** Built from the blocks above. */
  content: string;
  footer?: string;
  links?: Link[];
  /** Shown next to the logo, such as the order number. */
  aside?: string;
  /** A web page has to carry its own logo, an email has it attached. */
  page?: boolean;
}) {
  const logo = ({ id, png }: (typeof logos)[number], style: string) =>
    `<img class="${id}" src="${page ? "data:image/png;base64," + png : "cid:" + id}" width="98" height="38" alt="Pixea" style="border:0;${style}">`;
  const heading =
    footer ||
    (links.some(({ href }) => /^(mailto|tel):/.test(href))
      ? locale === "sk"
        ? "Kontakt"
        : "Contact"
      : "");
  const close = heading || links.length;
  const themed = `
body,.back{background:${dark.page}!important;color:${dark.ink}!important}
.card{background:${dark.surface}!important;color:${dark.ink}!important}
.panel,.tint{background:${dark.tint}!important}
.muted{color:${dark.muted}!important}
.link{color:${dark.link}!important}
.line{border-color:${dark.line}!important}
.action,.primary{background:${dark.action}!important;color:${dark["on-action"]}!important}
.rest{background:${dark.line}!important}
.ink{background:${dark.ink}!important}
.logo-light{display:none!important}
.logo-dark{display:block!important;width:98px!important;height:38px!important;max-height:none!important}`;
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escape(title)}</title>
<style>
:root{color-scheme:light dark}
@media(max-width:480px){.pad{padding-left:20px!important;padding-right:20px!important}}
@media(prefers-color-scheme:dark){${themed}
}
</style>
</head>
<body style="margin:0;padding:0;background:${light.surface};color:${light.ink};${font}">
<div style="display:none;max-height:0;overflow:hidden">${escape(preview)}</div>
<${table} width="100%" class="back" style="background:${light.surface}"><tr><td align="center" style="padding:24px 12px">
<${table} width="100%" class="card" style="max-width:560px;border-radius:20px;background:${light.page};color:${light.ink};text-align:left;${font}">
<tr><td class="pad" style="padding:26px 32px 0">
<${table} width="100%"><tr><td>
${logo(logos[0], "display:block")}
<!--[if !mso]><!-->${logo(logos[1], "display:none;width:0;height:0;max-height:0")}<!--<![endif]-->
</td>${aside ? `<td align="right" class="muted" style="font-size:14px;line-height:20px;color:${light.muted}">${escape(aside)}</td>` : ""}</tr></table>
</td></tr>
<tr><td class="pad" style="padding:24px 32px ${close ? "8px" : "28px"}">
<h1 style="margin:0 0 14px;font-size:26px;line-height:32px;font-weight:700;letter-spacing:-.4px;${wrap}">${escape(title)}</h1>
${content}
</td></tr>
${
  close
    ? `<tr><td class="pad" style="padding:0 32px 28px">
<${table} width="100%"><tr><td class="line muted" style="border-top:1px solid ${light.line};padding-top:18px;font-size:14px;line-height:22px;color:${light.muted}">
${heading ? `<p style="margin:0${links.length ? " 0 10px" : ""}">${escape(heading)}</p>` : ""}
${links.length ? `<p style="margin:0">${links.map(reach).join(" &nbsp; ")}</p>` : ""}
</td></tr></table>
</td></tr>`
    : ""
}
</table>
<${table} width="100%" class="legal" style="max-width:560px">
<tr><td class="pad muted" align="center" style="padding:16px 32px 0;font-size:13px;line-height:20px;color:${light.muted};text-align:center">${imprint(locale).map(escape).join("<br>")}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

/** The logos travel inside the email, so they show without loading anything
 *  from the internet. Every email built by letter() needs them. */
export const attached = logos.map(({ id, png }) => ({
  filename: id + ".png",
  content: png,
  contentType: "image/png",
  contentId: id,
}));

/** The same attachments for requests made without the Resend library. */
export const forApi = (files: typeof attached) =>
  files.map(({ filename, content, contentType, contentId }) => ({
    filename,
    content,
    content_type: contentType,
    content_id: contentId,
  }));
