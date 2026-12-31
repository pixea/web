import { createHash } from "node:crypto";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Locales } from "@/i18n/locales";
import getDb from "@/db";
import { getShop } from "@/db/shop";
import { approvedPage } from "@/lib/shop-content";
import { defaults, fill, history, type ShopDetails } from "@/lib/shop-details";
import en from "../../content/en.json";
import sk from "../../content/sk.json";

const pages = { en, sk };
export type PageName = keyof typeof en;

/** Drafts can be read and tried outside the live shop only. */
const drafts = () =>
  process.env.PIXEA_ENVIRONMENT !== "production" ||
  process.env.PIXEA_POLICY_DRAFTS === "1";

const read = (page: PageName, locale: Locales, shop: ShopDetails) =>
  fill(pages[locale][page].markdown, shop, locale);

export async function policyPage(page: PageName, locale: Locales) {
  const { approved } = pages[locale][page];
  const markdown = read(page, locale, await getShop());
  const content = approvedPage({ approved: approved || drafts(), markdown });
  return content && { content, draft: !approved };
}

const fingerprint = (locale: Locales, shop: ShopDetails) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        read("terms", locale, shop),
        read("privacy", locale, shop),
      ]),
    )
    .digest("hex");

/** Names the exact texts a customer agrees to. Without them nobody can order. */
export async function termsVersion(locale: Locales) {
  if (
    !(await policyPage("terms", locale)) ||
    !(await policyPage("privacy", locale))
  )
    return;
  return fingerprint(locale, await getShop());
}

/** The terms as a file for the order email, which customers can keep. The
 *  email can go out after our details change, so it looks for the details
 *  the customer saw. */
export async function termsFile(locale: Locales, version: string) {
  const shop = await getShop();
  const agreed =
    fingerprint(locale, shop) === version
      ? shop
      : [
          ...((await history(getDb().$client)) ?? []).map((v) => v.details),
          defaults,
        ].find((details) => fingerprint(locale, details) === version);
  const text = read("terms", locale, agreed ?? shop)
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
