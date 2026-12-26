import type { Locales } from "@/i18n/locales";
import contact from "../../content/contact.json";

export const support = {
  email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact.email)
    ? contact.email
    : null,
  phone: /^\+[1-9]\d{6,14}$/.test(contact.phone.replaceAll(" ", ""))
    ? contact.phone
    : null,
};

export function supportLinks(locale: Locales) {
  const links = [];
  if (support.email) {
    links.push({
      label: support.email,
      href: "mailto:" + support.email,
    });
  }
  if (support.phone) {
    const digits = support.phone.replaceAll(" ", "");
    const label =
      locale === "sk" && /^\+4219\d{8}$/.test(digits)
        ? digits.replace(/^\+421(\d{3})(\d{3})(\d{3})$/, "0$1 $2 $3")
        : support.phone;
    links.push({ label, href: "tel:" + digits });
  }
  return links;
}
