import { useTranslations } from "next-intl";
import { money } from "@/shop/copy";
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
  const reminder = reward.source === "reminder";
  const until =
    reward.expiresAt && !accepted
      ? new Date(reward.expiresAt).toLocaleString(
          locale === "sk" ? "sk-SK" : "en-GB",
          {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Europe/Bratislava",
          },
        )
      : null;
  return (
    <p className="flex justify-between gap-3 text-[var(--ok)]">
      <span>
        {reminder
          ? locale === "sk"
            ? "Zľava " + reward.percent + " % na tlač"
            : reward.percent + "% off prints"
          : t("saving", {
              percent: reward.percent,
              eligible: money(reward.eligible, locale),
            })}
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
