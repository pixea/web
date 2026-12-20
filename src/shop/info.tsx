import { getLocale } from "next-intl/server";
import { Button } from "@radix-ui/themes";
import Markdown from "react-markdown";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/routing";
import { labels } from "./labels";
import { rates } from "./delivery";
import { money } from "./pricing";
import { methods } from "./model";

const content = {
  about: {
    en: [
      "About Pixea",
      "We print your photographs in Giraltovce, Slovakia. Choose a different number of copies for each photo, check the price as you go, and save your work with an email code.",
    ],
    sk: [
      "O nás",
      "Vaše fotografie tlačíme v Giraltovciach. Pri každej fotografii si zvolíte počet kópií, priebežne vidíte cenu a pomocou e-mailového kódu si môžete uložiť rozpracovanú objednávku.",
    ],
  },
  contact: {
    en: [
      "Help and contact",
      "For help with an order, email [info@pixea.sk](mailto:info@pixea.sk). Include your order number if you have one.\n\n**D.MEDIA, s.r.o.** · Dom služieb, Dukelská 57/64, 087 01 Giraltovce, Slovakia",
    ],
    sk: [
      "Pomoc a kontakt",
      "Napíšte nám na [info@pixea.sk](mailto:info@pixea.sk). Ak už máte číslo objednávky, uveďte ho v správe.\n\n**D.MEDIA, s.r.o.** · Dom služieb, Dukelská 57/64, 087 01 Giraltovce, Slovensko",
    ],
  },
  delivery: {
    en: [
      "Delivery and payment",
      "Choose delivery at checkout. For bank transfers, use the reference on your confirmed order. For payment on delivery, pay the amount shown when you receive the parcel.",
    ],
    sk: [
      "Doprava a platba",
      "Dopravu zvolíte pri objednávke. Pri prevode použite variabilný symbol z potvrdenej objednávky. Pri dobierke zaplatíte uvedenú sumu pri prevzatí.",
    ],
  },
  terms: {
    en: ["Terms and conditions", process.env.PIXEA_TERMS_EN],
    sk: ["Obchodné podmienky", process.env.PIXEA_TERMS_SK],
  },
  privacy: {
    en: ["Privacy policy", process.env.PIXEA_PRIVACY_EN],
    sk: ["Ochrana osobných údajov", process.env.PIXEA_PRIVACY_SK],
  },
};
export default async function Info({ page }: { page: keyof typeof content }) {
  const locale = (await getLocale()) as Locales,
    t = labels[locale];
  const [title, body] = content[page][locale];
  const choices = rates();
  return (
    <article className="shop max-w-3xl">
      <h1>{title}</h1>
      <Markdown skipHtml>
        {body ||
          (locale === "sk"
            ? "Dokument zatiaľ nie je zverejnený. Kontaktujte [info@pixea.sk](mailto:info@pixea.sk)."
            : "This document is pending publication. Contact [info@pixea.sk](mailto:info@pixea.sk).")}
      </Markdown>
      {page === "delivery" &&
        methods.map((m) => {
          const r = choices[m];
          return (
            r && (
              <p key={m}>
                {t[m]} · {money(r.shipping, locale)}{" "}
                {r.cod !== null && " · " + t.cod + " +" + money(r.cod, locale)}
              </p>
            )
          );
        })}
      <Button size="3" asChild>
        <Link href="/order">{t.start}</Link>
      </Button>
    </article>
  );
}
