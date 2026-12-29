import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";
import { OrderSteps, StepLink } from "./order-steps";

export const stepIds = ["photos", "print", "delivery", "check"] as const;

export type Target = ComponentProps<typeof Link>["href"] | (() => void);
export type Back = {
  to: Target;
  /** What Back opens. Without it, Back opens the step before this one. */
  place?: "home" | "bag" | "settings";
};

/** The progress of an order in a panel of its own, then the way back. The
 *  page's title comes right after it, so every step starts the same way. */
export function Steps({
  current,
  back,
  previous = back?.place ? undefined : back?.to,
}: {
  current: number;
  back?: Back;
  /** What the step before this one opens, when Back leads elsewhere. */
  previous?: Target;
}) {
  const t = useTranslations("Print");
  return (
    <div className={back ? "mb-1" : "mb-6"}>
      <OrderSteps
        label={t("progress")}
        steps={stepIds.map((id) => t(`steps.${id}`))}
        current={current}
        previous={previous}
      />
      {back && (
        <StepLink to={back.to} className="text-link mt-4 gap-1.5">
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t(`back.${back.place ?? (stepIds[current - 1] || "home")}`)}
        </StepLink>
      )}
    </div>
  );
}
