import { useTranslations } from "next-intl";
import { OrderSteps } from "./order-steps";

export const stepIds = ["photos", "delivery", "check"] as const;

export function Steps({ current }: { current: number }) {
  const t = useTranslations("Print");
  return (
    <div className="mb-6">
      <OrderSteps
        label={t("progress")}
        steps={stepIds.map((id) => t(`steps.${id}`))}
        current={current}
      />
    </div>
  );
}
