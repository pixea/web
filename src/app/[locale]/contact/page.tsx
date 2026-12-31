import {
  BuildingOffice2Icon,
  EnvelopeIcon,
  MapPinIcon,
  PhoneIcon,
} from "@heroicons/react/24/outline";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { seller, shopAddress } from "@/lib/seller";
import { support, supportLinks } from "@/lib/support";
import getDb from "@/db";
import { publicExcerpt } from "@/shop/feedback";
import ContactForm from "./form";

function Detail({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof EnvelopeIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative border-t border-[var(--line)] py-5 pl-10 [overflow-wrap:anywhere]">
      <dt className="text-sm text-[var(--muted)]">
        <Icon
          className="absolute left-0 top-5 size-6 text-[var(--link)]"
          aria-hidden
        />
        {label}
      </dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

export default async function ContactPage() {
  const locale = (await getLocale()) as Locales;
  const t = await getTranslations("Contact");
  const links = supportLinks(locale);
  const feedback = await getTranslations("Feedback");
  const excerpt = await publicExcerpt(getDb().$client, locale);
  const preview = process.env.PIXEA_ENVIRONMENT !== "production";
  return (
    <Container className="w-full">
      <article className="py-4 md:py-10">
        <header className="max-w-2xl">
          <h1 className="display">{t("title")}</h1>
          <p className="mt-4 text-pretty text-lg text-[var(--muted)]">
            {t("lead")}
          </p>
        </header>
        <div className="mt-8 grid gap-10 md:mt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="min-w-0">
            <dl className="border-b border-[var(--line)]">
              {links.map(({ label, href }) => {
                const phone = href.startsWith("tel:");
                return (
                  <Detail
                    key={href}
                    icon={phone ? PhoneIcon : EnvelopeIcon}
                    label={t(phone ? "phone" : "mail")}
                  >
                    <a
                      href={href}
                      className="inline-flex min-h-11 items-center text-lg text-[var(--link)] underline-offset-4 hover:underline"
                    >
                      {label}
                    </a>
                  </Detail>
                );
              })}
              <Detail icon={MapPinIcon} label={t("shop")}>
                {shopAddress}
              </Detail>
              <Detail icon={BuildingOffice2Icon} label={t("company")}>
                {seller.name}
                <p className="font-normal text-[var(--muted)]">
                  {seller.street}, {seller.zip} {seller.city}
                  <br />
                  IČO {seller.companyId} · DIČ {seller.taxId}
                  <br />
                  IČ DPH {seller.vatId}
                </p>
              </Detail>
            </dl>
            {!links.length && <p className="mt-5">{t("unavailable")}</p>}
            {excerpt && (
              <figure className="mt-8">
                <blockquote className="text-lg leading-snug [overflow-wrap:anywhere]">
                  {locale === "sk" ? "„" : "“"}
                  {excerpt}
                  {locale === "sk" ? "“" : "”"}
                </blockquote>
                <figcaption className="mt-2 text-sm text-[var(--muted)]">
                  {feedback("disclosure")}
                </figcaption>
              </figure>
            )}
          </div>
          {support.email && (
            <section className="panel min-w-0 self-start sm:p-8">
              <ContactForm preview={preview} />
            </section>
          )}
        </div>
      </article>
    </Container>
  );
}
