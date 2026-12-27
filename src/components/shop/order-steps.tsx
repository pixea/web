import { CheckIcon } from "@heroicons/react/24/solid";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { brandColors } from "./color-strip";
import type { Target } from "./steps";

/** Opens another page, or goes back within this one. */
export function StepLink({
  to,
  className,
  children,
}: {
  to: Target;
  className?: string;
  children: ReactNode;
}) {
  return typeof to === "function" ? (
    <button type="button" className={className} onClick={to}>
      {children}
    </button>
  ) : (
    <Link href={to} className={className}>
      {children}
    </Link>
  );
}

export function OrderSteps({
  label,
  steps,
  current,
  previous,
}: {
  label: string;
  steps: string[];
  /** Zero-based. Pass steps.length once everything is done. */
  current: number;
  /** Makes the step before this one a link. */
  previous?: Target;
}) {
  return (
    <nav aria-label={label}>
      <ol className="grid grid-cols-3 gap-2">
        {steps.map((step, index) => {
          const content = (
            <>
              <span
                aria-hidden
                className="h-1 overflow-hidden rounded-full bg-[var(--line)]"
              >
                <span
                  className="block h-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-500"
                  style={{
                    background: brandColors[index % brandColors.length],
                    transform: `scaleX(${index <= current ? 1 : 0})`,
                  }}
                />
              </span>
              <span className="flex items-start gap-1">
                {index < current ? (
                  <CheckIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                ) : (
                  <span>{index + 1}.</span>
                )}
                {step}
              </span>
            </>
          );
          const layout = "flex flex-col gap-1.5";
          return (
            <li
              key={step}
              aria-current={index === current ? "step" : undefined}
              className={cn(
                "text-xs min-[370px]:text-sm leading-tight",
                index === current ? "font-bold" : "text-[var(--muted)]",
              )}
            >
              {previous && index === current - 1 ? (
                <StepLink
                  to={previous}
                  className={cn(
                    layout,
                    "-my-2 min-h-11 w-full py-2 text-left underline-offset-4 hover:text-[var(--link)] hover:underline",
                  )}
                >
                  {content}
                </StepLink>
              ) : (
                <span className={layout}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
