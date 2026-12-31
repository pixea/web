import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { OrderSteps, StepLink } from "./order-steps";

export const stepIds = ["files", "print", "delivery", "check"] as const;

export type Target = ComponentProps<typeof Link>["href"] | (() => void);

/** Where the order stands. Every step starts the same way, and every earlier
 *  step can be opened from here. */
export function Steps({
  current,
  links,
}: {
  current: number;
  links?: (Target | undefined)[];
}) {
  const t = useTranslations("Print");
  const order = useTranslations("Order");
  return (
    <div className="mb-6">
      <h1 className="sr-only">{order("title")}</h1>
      <OrderSteps
        label={t("progress")}
        steps={stepIds.map((id) => t(`steps.${id}`))}
        current={current}
        links={links}
      />
    </div>
  );
}

/** The same bar closes every step: back on the left, onward on the right. */
export function StepBar({
  back,
  children,
  info,
  className,
}: {
  /** The first step has none. */
  back?: Target;
  /** What it costs so far. */
  info?: ReactNode;
  /** The button that moves on. */
  children: ReactNode;
  className?: string;
}) {
  const t = useTranslations("OrderItem");
  return (
    <div
      className={cn(
        "sticky bottom-0 z-[2] -mx-4 mt-6 flex items-center gap-2 min-[375px]:gap-3 border-t border-[var(--line)] bg-[var(--page)] px-4 py-3 md:mx-0 md:px-0",
        className,
      )}
    >
      {back && (
        <StepLink to={back} className="btn btn-quiet shrink-0 px-4">
          {t("back")}
        </StepLink>
      )}
      <div aria-live="polite" className="ml-auto min-w-min text-right">
        {info}
      </div>
      {children}
    </div>
  );
}
