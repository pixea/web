import { useTranslations } from "next-intl";
import { deadline, money, percentage } from "@/shop/copy";
import type { Saving } from "@/shop/model";
import type { Locales } from "@/i18n/locales";

export default function RewardLine({
  reward,
  locale,
  accepted = false,
}: {
  reward: Saving;
  locale: Locales;
  accepted?: boolean;
}) {
  const t = useTranslations("Rewards");
  const until =
    reward.expiresAt && !accepted ? deadline(reward.expiresAt, locale) : null;
  const label =
    reward.source === "gallery"
      ? (locale === "sk" ? "Zľava od fotografa" : "Photographer discount") +
        (reward.percent ? " · " + percentage(reward.percent, locale) : "")
      : reward.source === "customer"
        ? (locale === "sk" ? "Vaša zľava" : "Your discount") +
          (reward.percent ? " · " + percentage(reward.percent, locale) : "")
        : reward.source === "reminder"
          ? locale === "sk"
            ? "Zľava " + reward.percent + " % na tlač"
            : reward.percent + "% off prints"
          : t("saving", {
              percent: reward.percent,
              eligible: money(reward.eligible, locale),
            });
  return (
    <p className="flex justify-between gap-3 text-[var(--ok)]">
      <span>
        {label}
        {until && (
          <span className="block text-sm text-[var(--muted)]">
            {locale === "sk" ? "Platí do " : "Valid until "}
            {until}
          </span>
        )}
      </span>
      <span className="whitespace-nowrap">−{money(reward.cents, locale)}</span>
    </p>
  );
}
