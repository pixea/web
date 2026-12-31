import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { brandColors } from "./color-strip";
import type { Target } from "./steps";

/** Blue, pink, yellow and black, like the inks. Black turns white in the dark. */
const inks = [...brandColors, "var(--ink)"];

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
  links = [],
}: {
  label: string;
  steps: string[];
  /** Zero-based. Pass steps.length once everything is done. */
  current: number;
  /** What the steps before this one open. */
  links?: (Target | undefined)[];
}) {
  return (
    <nav aria-label={label}>
      <ol className="grid grid-cols-4 gap-2">
        {steps.map((step, index) => {
          const link = index < current ? links[index] : undefined;
          const content = (
            <>
              <span
                aria-hidden
                className="h-1 overflow-hidden rounded-full bg-[var(--line)]"
              >
                <span
                  className="block h-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-500"
                  style={{
                    background: inks[index % inks.length],
                    transform: `scaleX(${index <= current ? 1 : 0})`,
                  }}
                />
              </span>
              <span
                className={cn(
                  link && "text-[var(--link)] underline underline-offset-4",
                )}
              >
                {index + 1}. {step}
              </span>
            </>
          );
          const layout = "flex flex-col gap-1.5";
          return (
            <li
              key={step}
              aria-current={index === current ? "step" : undefined}
              className={cn(
                "min-w-0 text-[0.8125rem] leading-tight min-[370px]:text-sm",
                index === current ? "font-bold" : "text-[var(--muted)]",
              )}
            >
              {link ? (
                <StepLink
                  to={link}
                  className={cn(
                    layout,
                    "-my-2 min-h-11 w-full py-2 text-left font-semibold",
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
