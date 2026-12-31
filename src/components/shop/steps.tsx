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
  place?: "home" | "bag" | "photos" | "print" | "settings";
};

/** The order title, then the progress in a panel of its own, then the way
 *  back. Every step starts the same way. */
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
  const order = useTranslations("Order");
  return (
    <div className="mb-5">
      <h1 className="mb-5">{order("title")}</h1>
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
