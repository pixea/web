import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { defaults, history } from "@/lib/shop-details";
import StaffHeading from "../orders/heading";
import { fields, flatten, label } from "./fields";
import DetailsForm from "./form";

export default async function ShopDetailsPage() {
  const locale = (await getLocale()) as Locales;
  if ((await auth())?.user.role !== "admin") {
    const path = getPathname({ locale, href: "/shop-details" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const t = await getTranslations("ShopDetails");
  const db = getDb().$client;
  const [versions, invoice] = await Promise.all([
    history(db),
    db.prepare("SELECT 1 FROM invoice LIMIT 1").first(),
  ]);
  const past = (versions ?? []).map(
    ({ id, details, changedAt, changedBy }, i) => {
      const now = flatten(details);
      const before = flatten(versions?.[i + 1]?.details ?? defaults);
      return {
        id,
        changedBy,
        date: new Date(changedAt),
        changes: fields
          .filter((name) => now[name] !== before[name])
          .map((name) => ({ name, from: before[name], to: now[name] })),
      };
    },
  );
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
        key={versions?.[0]?.id ?? 0}
        current={flatten(versions?.[0]?.details ?? defaults)}
        revision={versions?.[0]?.id ?? 0}
        locked={!!invoice}
        available={!!versions}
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
