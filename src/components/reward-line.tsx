import { useTranslations } from "next-intl";
import { money } from "@/shop/copy";
import type { Saving } from "@/shop/model";
import type { Locales } from "@/i18n/locales";

export default function RewardLine({
  reward,
  locale,
}: {
  reward: Saving;
  locale: Locales;
}) {
  const t = useTranslations("Rewards");
  return (
    <p className="flex justify-between gap-3 text-[var(--ok)]">
      <span>
        {t("saving", {
          percent: reward.percent,
          eligible: money(reward.eligible, locale),
        })}
      </span>
      <span className="whitespace-nowrap">−{money(reward.cents, locale)}</span>
    </p>
  );
}
