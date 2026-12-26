import { createHash } from "node:crypto";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Locales } from "@/i18n/locales";
import { approvedPage } from "@/lib/shop-content";
import en from "../../content/en.json";
import sk from "../../content/sk.json";

const pages = { en, sk };
export type PageName = keyof typeof en;

/** Drafts can be read and tried outside the live shop only. */
const drafts = () =>
  process.env.PIXEA_ENVIRONMENT !== "production" ||
  process.env.PIXEA_POLICY_DRAFTS === "1";

export function policyPage(page: PageName, locale: Locales) {
  const { approved, markdown } = pages[locale][page];
  const content = approvedPage({ approved: approved || drafts(), markdown });
  return content && { content, draft: !approved };
}

/** Names the exact texts a customer agrees to. Without them nobody can order. */
export function termsVersion(locale: Locales) {
  if (!policyPage("terms", locale) || !policyPage("privacy", locale)) return;
  const { terms, privacy } = pages[locale];
  return createHash("sha256")
    .update(JSON.stringify([terms.markdown, privacy.markdown]))
    .digest("hex");
}

/** The terms as a file for the order email, which customers can keep. */
export function termsFile(locale: Locales) {
  const text = pages[locale].terms.markdown
    .replace(/^#+ /gm, "")
    .replaceAll("**", "")
    .replace(/\[([^\]]+)\]\((?:mailto:|tel:)[^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
  return {
    filename: locale === "sk" ? "obchodne-podmienky.txt" : "terms.txt",
    // The mark tells older programs that the text has accents.
    content: Buffer.from("\ufeff" + text).toString("base64"),
  };
}

/** The EU asks sellers to send the official notice with the order email. */
export async function guaranteeFile(locale: Locales) {
  const file = await getCloudflareContext().env.ASSETS.fetch(
    `https://assets.local/legal/guarantee-${locale}.pdf`,
  );
  if (!file.ok) throw new Error("Missing guarantee notice");
  return {
    filename: locale === "sk" ? "zakonna-zaruka.pdf" : "legal-guarantee.pdf",
    content: Buffer.from(await file.arrayBuffer()).toString("base64"),
  };
}
