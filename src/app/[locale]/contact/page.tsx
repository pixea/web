import { EnvelopeIcon, PhoneIcon } from "@heroicons/react/24/outline";
import { getLocale, getTranslations } from "next-intl/server";
import { Photo } from "@/components/shop/photo";
import { PrintPair } from "@/components/print-pair";
import type { Locales } from "@/i18n/locales";
import { support, supportLinks } from "@/lib/support";
import getDb from "@/db";
import { publicExcerpt } from "@/shop/feedback";
import ContactForm from "./form";
import styles from "./contact.module.css";

export default async function ContactPage() {
  const locale = (await getLocale()) as Locales;
  const t = await getTranslations("Contact");
  const links = supportLinks(locale);
  const feedback = await getTranslations("Feedback");
  const excerpt = await publicExcerpt(getDb().$client, locale);
  const preview = process.env.PIXEA_ENVIRONMENT !== "production";
  return (
    <article className={styles.card}>
      <div className={styles.stamp} aria-hidden>
        <div>
          <Photo
            src="/products/photo.jpg"
            alt=""
            sizes="70px"
            loading="eager"
            className="size-full"
            imageClassName="object-[72%_center]"
          />
        </div>
        <svg
          viewBox="0 0 92 44"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.55"
        >
          <path d="M2 9Q13 1 24 9T46 9T68 9T90 9M2 20Q13 12 24 20T46 20T68 20T90 20M2 31Q13 23 24 31T46 31T68 31T90 31" />
        </svg>
      </div>
      <div className={styles.details}>
        <h1 className="display">
          {t("title")}{" "}
          <span className="block text-[var(--link)]">{t("help")}</span>
        </h1>
        {links.map(({ label, href }) => {
          const Icon = href.startsWith("tel:") ? PhoneIcon : EnvelopeIcon;
          return (
            <a
              key={href}
              href={href}
              className="flex items-center gap-3 min-h-11 w-fit text-lg md:text-xl hover:underline underline-offset-4"
            >
              <Icon
                className="size-6 shrink-0 text-[var(--link)]"
                aria-hidden
              />
              {label}
            </a>
          );
        })}
        {!links.length && <p>{t("unavailable")}</p>}
        {excerpt && (
          <figure className="mt-6 mb-3 max-w-sm">
            <blockquote className="text-lg leading-snug italic [overflow-wrap:anywhere]">
              {locale === "sk" ? "„" : "“"}
              {excerpt}
              {locale === "sk" ? "“" : "”"}
            </blockquote>
            <figcaption className="mt-2 text-sm text-[var(--muted)]">
              {feedback("disclosure")}
            </figcaption>
          </figure>
        )}
        <div className={styles.photos}>
          <PrintPair />
        </div>
      </div>
      {support.email && (
        <section className={styles.message}>
          <ContactForm preview={preview} />
        </section>
      )}
    </article>
  );
}
