import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";
import { OrderSteps, StepLink } from "./order-steps";

export const stepIds = ["photos", "delivery", "check"] as const;

export type Target = ComponentProps<typeof Link>["href"] | (() => void);
export type Back = {
  to: Target;
  /** What Back opens. Without it, Back opens the step before this one. */
  place?: "home" | "bag" | "settings";
};

/** The progress of an order, with a way back on every step. */
export function Steps({ current, back }: { current: number; back?: Back }) {
  const t = useTranslations("Print");
  return (
    <div className="mb-6">
      {back && (
        <StepLink to={back.to} className="text-link -mt-2 mb-1 gap-1.5 text-sm">
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t(`back.${back.place ?? (stepIds[current - 1] || "home")}`)}
        </StepLink>
      )}
      <OrderSteps
        label={t("progress")}
        steps={stepIds.map((id) => t(`steps.${id}`))}
        current={current}
        previous={back?.place ? undefined : back?.to}
      />
    </div>
  );
}
