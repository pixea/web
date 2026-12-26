import type { Locales } from "@/i18n/locales";
import contact from "../../content/contact.json";
import { contactDetails } from "./shop-content";

export const support = contactDetails(contact);

export function supportLinks(locale: Locales, order?: string) {
  const links = [];
  if (support.email) {
    const subject = order
      ? "?subject=" + encodeURIComponent("Pixea " + order)
      : "";
    links.push({
      label: support.email,
      href: "mailto:" + support.email + subject,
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
