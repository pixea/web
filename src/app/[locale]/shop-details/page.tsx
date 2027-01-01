import { can } from "@/lib/acl";
import DeliveryForm from "./delivery";
import { defaults, savedDelivery } from "@/shop/current-shipping";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { readSettings } from "@/shop/settings/read";
import StaffHeading from "../orders/heading";
import { label } from "@/shop/settings/fields";
import DetailsForm from "./form";

export default async function ShopDetailsPage() {
  const locale = (await getLocale()) as Locales;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({ locale, href: "/shop-details" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const t = await getTranslations("ShopDetails");
  const db = getDb().$client;
  const { current, revision, locked, available, past } = await readSettings(db);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  return (
    <Container className="w-full" mt="5">
      <StaffHeading title={t("title")} />
      <p className="mt-2 text-[var(--muted)]">{t("lead")}</p>
      <DetailsForm
        key={revision}
        current={current}
        revision={revision}
        locked={locked}
        available={available}
      />
      <DeliveryForm
        settings={(await savedDelivery()) ?? defaults}
        sk={locale === "sk"}
      />
      {!!past.length && (
        <section className="mt-12">
          <h2 className="text-xl font-bold">{t("history")}</h2>
          <ol className="mt-3 divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {past.map(({ id, changedBy, date: at, changes }) => (
              <li key={id} className="py-4 [overflow-wrap:anywhere]">
                <p className="text-sm text-[var(--muted)]">
                  {date.format(at)} · {changedBy || t("someone")}
                </p>
                <ul className="mt-1 grid gap-1">
                  {changes.map(({ name, from, to }) => (
                    <li key={name}>
                      <span className="font-semibold">{t(label(name))}:</span>{" "}
                      <del className="text-[var(--muted)]">
                        {from || t("empty")}
                      </del>{" "}
                      → {to || t("empty")}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
      )}
    </Container>
  );
}
